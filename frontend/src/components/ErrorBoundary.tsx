import { Component, type ReactNode } from "react";

interface Props { children: ReactNode }
interface State { hasError: boolean; error?: Error }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center px-6">
          <div className="max-w-sm text-center space-y-3">
            <p className="text-3xl opacity-20">⚠</p>
            <p className="text-sm font-medium text-[#1d1d1f]">예기치 않은 오류가 발생했습니다</p>
            <p className="text-xs text-muted">{this.state.error?.message}</p>
            <button
              className="btn-primary text-xs"
              onClick={() => window.location.reload()}
            >
              페이지 새로고침
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
