import {startTransition, useState, useRef} from 'react';
import {save} from './common';

export default function Screen() {
  const [stock, setStock] = useState(0);
  const [error, setError] = useState('');
  const retry = useRef(null);
  function send() {
    startTransition(async tx => {
      const saved = await save('A');
      tx.run(() => setStock(saved));
      retry.current = () => tx.run(() => setStock(99));
    });
  }
  function late() {
    try {
      retry.current();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <>
      <button id="A" onClick={send}>
        保存
      </button>
      <button id="late" onClick={late}>
        後から再使用
      </button>
      確定<output id="confirmed">{stock}</output>
      <output id="error">{error}</output>
    </>
  );
}
