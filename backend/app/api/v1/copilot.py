import json
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.copilot import CopilotConversation, CopilotMessage
from app.models.platform import Workspace
from app.schemas.copilot import (
    ConversationCreate,
    ConversationOut,
    CopilotMessageOut,
    CopilotStatusOut,
    MessageCreate,
    SqlValidateRequest,
)
from app.services.analytics_engine import load_mapped_workspace_data
from app.services.audit import record_audit_event
from app.services.copilot_service import answer_copilot_question, get_copilot_provider_status
from app.services.sql_validator import execute_sandboxed_readonly_sql

router = APIRouter(prefix="/copilot", tags=["ai-copilot"])


def _verify_ws(db: Session, org_id: str, workspace_id: str) -> Workspace:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.organization_id == org_id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return ws


@router.get("/status", response_model=CopilotStatusOut)
def copilot_status(auth: CurrentAuth = Depends(require_permission("copilot:use"))) -> CopilotStatusOut:
    return CopilotStatusOut(**get_copilot_provider_status())


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("copilot:use")),
    db: Session = Depends(get_db),
) -> list[ConversationOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    convs = (
        db.query(CopilotConversation)
        .filter(
            CopilotConversation.workspace_id == workspace_id,
            CopilotConversation.organization_id == auth.organization.id,
        )
        .order_by(CopilotConversation.updated_at.desc())
        .all()
    )
    return [
        ConversationOut(
            id=c.id,
            workspace_id=c.workspace_id,
            title=c.title,
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c in convs
    ]


@router.post("/conversations", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate,
    auth: CurrentAuth = Depends(require_permission("copilot:use")),
    db: Session = Depends(get_db),
) -> ConversationOut:
    _verify_ws(db, auth.organization.id, payload.workspace_id)
    conv = CopilotConversation(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        user_id=auth.user.id,
        title=payload.title.strip(),
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ConversationOut(
        id=conv.id,
        workspace_id=conv.workspace_id,
        title=conv.title,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


@router.get("/conversations/{conv_id}/messages", response_model=list[CopilotMessageOut])
def list_messages(
    conv_id: str,
    auth: CurrentAuth = Depends(require_permission("copilot:use")),
    db: Session = Depends(get_db),
) -> list[CopilotMessageOut]:
    conv = (
        db.query(CopilotConversation)
        .filter(CopilotConversation.id == conv_id, CopilotConversation.organization_id == auth.organization.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    msgs = (
        db.query(CopilotMessage)
        .filter(CopilotMessage.conversation_id == conv.id)
        .order_by(CopilotMessage.created_at.asc())
        .all()
    )
    return [
        CopilotMessageOut(
            id=m.id,
            conversation_id=m.conversation_id,
            role=m.role,
            content=m.content,
            evidence=json.loads(m.evidence_json) if m.evidence_json else None,
            tool_calls=json.loads(m.tool_calls_json) if m.tool_calls_json else [],
            created_at=m.created_at,
        )
        for m in msgs
    ]


@router.post("/conversations/{conv_id}/messages", response_model=CopilotMessageOut, status_code=status.HTTP_201_CREATED)
def send_message(
    conv_id: str,
    payload: MessageCreate,
    auth: CurrentAuth = Depends(require_permission("copilot:use")),
    db: Session = Depends(get_db),
) -> CopilotMessageOut:
    conv = (
        db.query(CopilotConversation)
        .filter(CopilotConversation.id == conv_id, CopilotConversation.organization_id == auth.organization.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    user_msg = CopilotMessage(
        conversation_id=conv.id,
        organization_id=auth.organization.id,
        role="user",
        content=payload.content.strip(),
    )
    db.add(user_msg)
    db.flush()

    answer = answer_copilot_question(db, auth.organization.id, conv.workspace_id, payload.content)
    assistant_msg = CopilotMessage(
        conversation_id=conv.id,
        organization_id=auth.organization.id,
        role="assistant",
        content=answer["content"],
        evidence_json=json.dumps(answer["evidence"], default=str),
        tool_calls_json=json.dumps(answer["tool_calls"]),
    )
    db.add(assistant_msg)

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=conv.workspace_id,
        user_id=auth.user.id,
        action="copilot.query",
        resource_type="copilot_conversation",
        resource_id=conv.id,
        details={"tools": [t["tool"] for t in answer["tool_calls"]]},
    )
    db.commit()
    db.refresh(assistant_msg)

    return CopilotMessageOut(
        id=assistant_msg.id,
        conversation_id=assistant_msg.conversation_id,
        role=assistant_msg.role,
        content=assistant_msg.content,
        evidence=answer["evidence"],
        tool_calls=answer["tool_calls"],
        created_at=assistant_msg.created_at,
    )


@router.delete("/conversations/{conv_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conv_id: str,
    auth: CurrentAuth = Depends(require_permission("copilot:use")),
    db: Session = Depends(get_db),
) -> None:
    conv = (
        db.query(CopilotConversation)
        .filter(CopilotConversation.id == conv_id, CopilotConversation.organization_id == auth.organization.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    db.delete(conv)
    db.commit()


@router.post("/sql/validate")
def run_validated_sql(
    payload: SqlValidateRequest,
    auth: CurrentAuth = Depends(require_permission("copilot:use")),
    db: Session = Depends(get_db),
) -> dict:
    _verify_ws(db, auth.organization.id, payload.workspace_id)
    loaded = load_mapped_workspace_data(db, auth.organization.id, payload.workspace_id)
    try:
        res = execute_sandboxed_readonly_sql(payload.sql, loaded["rows"])
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        user_id=auth.user.id,
        action="copilot.sql_execute",
        resource_type="workspace",
        resource_id=payload.workspace_id,
        details={"row_count": res["row_count"]},
    )
    db.commit()
    return res
