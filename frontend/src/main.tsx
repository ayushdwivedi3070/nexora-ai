import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { SelectSheetProvider } from "./components/ui/SelectSheet";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <SelectSheetProvider>
          <App />
        </SelectSheetProvider>
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>
);
