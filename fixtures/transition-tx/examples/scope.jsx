import {useState, useTransition, startTransition} from 'react';
import {save} from './common';

async function library(setStock, value) {
  await Promise.resolve();
  setStock(value);
}

export default function Screen({mode}) {
  const [stock, setStock] = useState(0);
  const [pending, start] = useTransition();
  function send() {
    start(async tx => {
      const saved = await save('A');
      if (mode === 'explicit') tx.run(() => setStock(saved));
      if (mode === 'forgot') setStock(saved);
      if (mode === 'library') {
        let task;
        tx.run(() => {
          task = library(setStock, saved);
        });
        await task;
      }
      if (mode === 'wrapped')
        await library(value => tx.run(() => setStock(value)), saved);
      if (mode === 'fresh') startTransition(() => setStock(saved));
      await save('finish');
    });
  }
  return (
    <>
      <button id="A" onClick={send}>
        保存
      </button>
      確定<output id="confirmed">{stock}</output>
      保存中<output id="pending">{String(pending)}</output>
    </>
  );
}
