const { app, BrowserWindow, ipcMain, Menu, shell } = require("electron");
const path = require("path");

const APP_URL = process.env.NEXORA_APP_URL || "https://nexora-bi.vercel.app";
const ALLOWED_HOSTS = new Set([
  "nexora-bi.vercel.app",
  "frontend-tawny-eight-24.vercel.app",
  "nexora-ai-t2j5.onrender.com",
  "localhost",
  "127.0.0.1",
]);

let mainWindow = null;

function isInternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "file:") return true;
    return ALLOWED_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "NEXORA AI",
    backgroundColor: "#0a0a0a",
    icon: path.join(__dirname, "assets", "icon.ico"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  // Minimal clean application menu (hidden by default, accessible with Alt)
  const menuTemplate = [
    {
      label: "NEXORA",
      submenu: [
        {
          label: "Reload",
          accelerator: "CmdOrCtrl+R",
          click: () => mainWindow && mainWindow.reload(),
        },
        {
          label: "Hard Reload",
          accelerator: "CmdOrCtrl+Shift+R",
          click: () => mainWindow && mainWindow.webContents.reloadIgnoringCache(),
        },
        {
          label: "Home",
          click: () => mainWindow && mainWindow.loadURL(APP_URL),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));

  mainWindow.once("ready-to-show", () => {
    if (mainWindow) {
      mainWindow.show();
    }
  });

  // Open external links in default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternalUrl(url)) {
      return { action: "allow" };
    }
    shell.openExternal(url).catch(() => undefined);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isInternalUrl(url)) {
      event.preventDefault();
      shell.openExternal(url).catch(() => undefined);
    }
  });

  // Clean offline screen when main frame fails to load (ignore ERR_ABORTED -3)
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _errorDesc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL && !validatedURL.startsWith("file://")) {
      mainWindow.loadFile(path.join(__dirname, "offline.html")).catch(() => undefined);
    }
  });

  // Keep native page title readable
  mainWindow.on("page-title-updated", (event) => {
    event.preventDefault();
    mainWindow.setTitle("NEXORA AI");
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // Load live NEXORA AI platform (auto-updates whenever Vercel deploys!)
  mainWindow.loadURL(APP_URL).catch(() => {
    mainWindow.loadFile(path.join(__dirname, "offline.html")).catch(() => undefined);
  });
}

// Single-instance lock: launching again focuses the open window
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  ipcMain.on("nexora:retry", () => {
    if (mainWindow) {
      mainWindow.loadURL(APP_URL).catch(() => undefined);
    }
  });

  app.whenReady().then(() => {
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
