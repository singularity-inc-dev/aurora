import { Component, type ReactNode } from 'react'
import { go } from '../store'
import { Lockup } from './Outside'

/** An address that leads nowhere. */
export const Lost = () => <section className="n-panel fin"><h1>This page does not exist</h1><p className="cap">The address may be old or have a typing mistake.</p><div className="fin-b"><button className="n-btn go" onClick={() => go('home')}>Go to Home</button><button className="n-btn" onClick={() => go('help')}>Get help</button></div></section>

/** When a screen breaks, the person gets a way on and not an empty page. Nothing on the server is touched by it. */
export class Safe extends Component<{ children: ReactNode }, { broke: boolean }> {
  state = { broke: false }
  static getDerivedStateFromError() { return { broke: true } }
  componentDidMount() { window.addEventListener('hashchange', this.on) }
  componentWillUnmount() { window.removeEventListener('hashchange', this.on) }
  on = () => { if (this.state.broke) this.setState({ broke: false }) }
  render() { return this.state.broke ? <><header className="o-top"><Lockup to="#home" /></header><main className="o-mid" role="alert"><div><h1>This screen stopped working</h1><p>Your jobs keep running and nothing is lost.</p></div><button className="n-btn go big full" onClick={() => location.reload()}>Load it again</button><a className="cap" href="#home" onClick={this.on}>Go to Home</a></main></> : this.props.children }
}
