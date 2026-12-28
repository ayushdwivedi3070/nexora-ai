from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class CopilotStatusOut(BaseModel):
    provider: str
    external_llm_configured: bool
    mode: str
    note: str


class ConversationCreate(BaseModel):
    workspace_id: str
    title: str = Field(default="New Copilot Session", min_length=1, max_length=200)


class ConversationOut(BaseModel):
    id: str
    workspace_id: str
    title: str
    created_at: datetime
    updated_at: datetime


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


class CopilotMessageOut(BaseModel):
    id: str
    conversation_id: str
    role: str
    content: str
    evidence: dict[str, Any] | None = None
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)
    created_at: datetime


class SqlValidateRequest(BaseModel):
    workspace_id: str
    sql: str = Field(min_length=1, max_length=2000)
