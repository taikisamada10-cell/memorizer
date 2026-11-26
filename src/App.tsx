/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { WorldQuizApp } from './app';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = mountRef.current;
    if (!node) return;
    const app = new WorldQuizApp(node);
    return () => {
      app.destroy();
    };
  }, []);

  return <div ref={mountRef} />;
}
