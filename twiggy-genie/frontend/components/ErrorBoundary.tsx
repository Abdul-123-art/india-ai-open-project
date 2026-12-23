import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Something went wrong while rendering this page.",
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F6F3] px-5 text-[#141517]">
          <div className="w-full max-w-md rounded-2xl border border-[#E3E2DC] bg-white p-6 text-center shadow-sm">
            <h1 className="font-display text-xl font-semibold text-[#141517]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[#5A5D62]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-[#C8431B] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#A83513]"
            >
              Reload Twiggy Genie
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
