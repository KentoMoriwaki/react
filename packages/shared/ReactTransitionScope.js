/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @flow
 */

import type {Transition} from 'react/src/ReactStartTransition';
import ReactSharedInternals from 'shared/ReactSharedInternals';

export type TransitionToken = {run: <T>(() => T) => T};

// The caller already installed this Transition. Only restore it for the
// synchronous part of run(). Never leave a global set across an await.
export function callWithToken<T>(
  transition: Transition,
  callback: TransitionToken => T,
): T {
  let open = true;
  function close() {
    open = false;
  }
  const tx = {
    run<R>(fn: () => R): R {
      if (!open) {
        // Keep the diagnostic readable in the local production experiment.
        // eslint-disable-next-line react-internal/prod-error-codes
        throw new Error('Transition token has expired.');
      }
      const previous = ReactSharedInternals.T;
      ReactSharedInternals.T = transition;
      try {
        return fn();
      } finally {
        ReactSharedInternals.T = previous;
      }
    },
  };
  try {
    const result = callback(tx);
    if (
      result != null &&
      typeof result === 'object' &&
      typeof result.then === 'function'
    ) {
      result.then(close, close);
    } else {
      close();
    }
    return result;
  } catch (error) {
    close();
    throw error;
  }
}
