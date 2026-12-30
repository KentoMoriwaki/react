import {Component, startTransition, useState} from 'react';

export async function save(id, base) {
  const response = await window.transport.save(id, base);
  if (!response.ok) throw new Error(response.error);
  return response.value;
}

export class Boundary extends Component {
  state = {error: null};
  static getDerivedStateFromError(error) {
    return {error};
  }
  render() {
    return this.state.error ? (
      <output id={'error' + this.props.id}>{this.state.error.message}</output>
    ) : (
      this.props.children
    );
  }
}

export function Tabs() {
  const [tab, setTab] = useState('会話');
  return (
    <>
      <button id="switch" onClick={() => startTransition(() => setTab('変更'))}>
        切替
      </button>
      <output id="tab">{tab}</output>
    </>
  );
}
