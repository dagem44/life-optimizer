// If a screen breaks, he still gets words and a way out instead of a blank page.
import { Component, type ReactNode } from "react";

export class Caught extends Component<{ children: ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  render() {
    if (!this.state.broke) return this.props.children;
    return (
      <main className="sign-in" role="alert">
        <h1>That screen broke</h1>
        <p>Your data is still saved in this browser. Opening the app again usually fixes it.</p>
        <button className="primary" onClick={() => { location.hash = "#/room"; location.reload(); }}>Open it again</button>
      </main>
    );
  }
}
