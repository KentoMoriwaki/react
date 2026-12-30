import {startTransition, useState} from 'react';
import {save} from './common';

export default function Screen({count}) {
  const [first, setFirst] = useState(0);
  const [second, setSecond] = useState(0);
  const [last, setLast] = useState(0);
  function send() {
    for (let i = 1; i <= count; i++) {
      startTransition(async () => {
        if (i === 1) setFirst(i);
        if (i === 2) setSecond(i);
        if (i === count) setLast(i);
        await save(String(i));
      });
    }
  }
  return (
    <>
      <button id="burst" onClick={send}>
        同時に開始
      </button>
      先頭<output id="first">{first}</output>
      2件目<output id="second">{second}</output>
      末尾<output id="last">{last}</output>
    </>
  );
}
