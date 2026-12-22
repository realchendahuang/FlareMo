import { Component, type ReactNode } from "react";

type LazyErrorBoundaryProps = {
  children: ReactNode;
  renderFallback?: (retry: () => void) => ReactNode;
};

type LazyErrorBoundaryState = {
  hasError: boolean;
};

/**
 * Isolates dynamic `import()` / `React.lazy` failures (e.g. offline chunk fetch
 * or post-deploy hash churn) inside non-critical widgets so a failed secondary
 * chunk degrades locally instead of unmounting the whole workspace.
 */
export class LazyErrorBoundary extends Component<
  LazyErrorBoundaryProps,
  LazyErrorBoundaryState
> {
  state: LazyErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): LazyErrorBoundaryState {
    return { hasError: true };
  }

  private readonly handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return this.props.renderFallback?.(this.handleRetry) ?? null;
    }
    return this.props.children;
  }
}
