import React from "react";

export default class ErrorBoundary extends React.Component {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary">
          <div className="error-box">
            <h2>⚠️ Module Failed to Load</h2>
            <p>This feature could not be loaded. Make sure all services are running.</p>
            <code>{this.state.error?.message}</code>
            <button onClick={() => this.setState({ hasError: false })} className="btn btn-primary">
              Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
