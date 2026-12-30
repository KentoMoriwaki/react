import {useRef, useState, useTransition, useOptimistic} from 'react';
import {Boundary, save} from './common';

function Button({setA, setB}) {
  const count = useRef(0);
  const [pending, start] = useTransition();
  const [busy, add] = useOptimistic('', (s, id) => s + id);
  function send() {
    const id = ++count.current === 1 ? 'A' : 'B';
    const setStock = id === 'A' ? setA : setB;
    start(async tx => {
      add(id);
      const saved = await save(id);
      tx.run(() => setStock(saved));
    });
  }
  return (
    <>
      <button id="send" onClick={send}>
        保存
      </button>
      保存中<output id="pending">{String(pending)}</output>
      仮表示<output id="busy">{busy}</output>
    </>
  );
}

export default function Screen() {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  return (
    <>
      <Boundary id="Button">
        <Button setA={setA} setB={setB} />
      </Boundary>
      A<output id="confirmedA">{a}</output>B<output id="confirmedB">{b}</output>
    </>
  );
}
