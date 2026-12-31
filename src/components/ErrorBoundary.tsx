import React from "react";

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("Axiom UI error:", error);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          className="w-full h-full flex items-center justify-center p-8"
          style={{ background: "var(--bg-canvas)", color: "var(--text-primary)" }}
        >
          <div className="max-w-[460px] w-full p-6 rounded-2xl ax-surface flex flex-col gap-3">
            <h2 className="text-[16px] font-semibold">Đã xảy ra lỗi hiển thị</h2>
            <p className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
              Dữ liệu học tập và bộ đếm nền vẫn an toàn trong SQLite. Bạn có thể tải lại giao diện ngay.
            </p>
            <pre
              className="text-[11.5px] font-mono-num p-3 rounded-lg overflow-auto max-h-[140px]"
              style={{ background: "var(--bg-input)", color: "var(--danger)" }}
            >
              {this.state.error.message}
            </pre>
            <div className="flex justify-end mt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="ax-btn-primary h-9 px-4 rounded-lg text-[13px] cursor-pointer"
              >
                Tải lại giao diện
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
