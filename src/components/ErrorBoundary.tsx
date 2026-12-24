import { Component, type ErrorInfo, type ReactNode } from 'react'

/** Keeps one broken screen from blanking the whole app. Reset by changing `resetKey`. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="empty-state" role="alert">
        <h3>Something went wrong</h3>
        <p>Try again or open another page.</p>
        <button className="pill solid" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    )
  }
}
