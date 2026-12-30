import {useActionState, startTransition, useState} from 'react';
import {Boundary, save, Tabs} from './common';

function Queue({id, shared}) {
  const [mirror, setMirror] = useState('');
  const [stock, dispatch, pending] = useActionState(
    async (previous, name, tx) => {
      await Promise.resolve();
      tx.run(() => setMirror(name));
      const value = await save(name, previous);
      return previous + value;
    },
    0
  );
  return (
    <>
      {(shared ? ['A', 'B'] : [id]).map(name => (
        <button
          key={name}
          id={name}
          onClick={() => startTransition(() => dispatch(name))}>
          保存{name}
        </button>
      ))}
      確定<output id={'confirmed' + id}>{stock}</output>
      処理<output id={'mirror' + id}>{mirror}</output>
      保存中<output id={'pending' + id}>{String(pending)}</output>
    </>
  );
}

export default function Screen({shared}) {
  return (
    <>
      <Boundary id="A">
        <Queue id="A" shared={shared} />
      </Boundary>
      {!shared && (
        <Boundary id="B">
          <Queue id="B" />
        </Boundary>
      )}
      <Tabs />
    </>
  );
}
