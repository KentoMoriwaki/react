import {startTransition, useState} from 'react';
import {Boundary, save} from './common';

function Stock({id}) {
  const [stock, setStock] = useState(0);
  function send() {
    startTransition(async tx => {
      const saved = await save(id);
      tx.run(() => setStock(saved));
    });
  }
  return (
    <>
      <button id={id} onClick={send}>
        保存{id}
      </button>
      確定<output id={'confirmed' + id}>{stock}</output>
    </>
  );
}

export default function Screen() {
  return (
    <>
      <Boundary id="A">
        <Stock id="A" />
      </Boundary>
      <Boundary id="B">
        <Stock id="B" />
      </Boundary>
    </>
  );
}
