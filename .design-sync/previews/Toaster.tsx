import { useEffect } from "react";
import { showUndoToast, toast, Toaster } from "continue-ui";

export const Success = () => {
  useEffect(() => {
    toast.success("Note updated", { duration: Infinity });
  }, []);
  return <Toaster position="top-center" />;
};

export const WithUndo = () => {
  useEffect(() => {
    showUndoToast({
      message: "Removed Hades from Up Next",
      onUndo: () => {},
      durationMs: Infinity,
    });
  }, []);
  return <Toaster position="top-center" />;
};

export const Failure = () => {
  useEffect(() => {
    toast.error("Could not save the note", {
      description: "Check your connection and try again.",
      duration: Infinity,
    });
  }, []);
  return <Toaster position="top-center" />;
};
