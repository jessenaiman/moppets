import { TooltipProvider } from "@/components/ui/tooltip";
import { StageApp } from "./StageApp.tsx";

export function App() {
  return (
    <TooltipProvider>
      <StageApp />
    </TooltipProvider>
  );
}
