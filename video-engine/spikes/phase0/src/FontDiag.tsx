import React, {useEffect, useState} from 'react';
import {AbsoluteFill, continueRender, delayRender} from 'remotion';
import {loadSpikeFonts} from './fonts';

// Diagnostic: which faces did Chrome actually load, and is Inter's tabular feature real (width of "1111" vs "8888").
export const FontDiag: React.FC = () => {
  const [h] = useState(() => delayRender('diag'));
  const [txt, setTxt] = useState('');
  useEffect(() => {
    loadSpikeFonts().then(async () => {
      await document.fonts.ready;
      const faces = Array.from(document.fonts).map((f) => `${f.family}:${f.status}`);
      const measure = (family: string, text: string, feat: string) => {
        const s = document.createElement('span');
        s.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:400 100px ${family};font-feature-settings:${feat}`;
        s.textContent = text; document.body.appendChild(s); const w = s.getBoundingClientRect().width; s.remove(); return Math.round(w * 10) / 10;
      };
      const rows = ['Inter', 'Segoe UI', 'serif'].map((fam) => `${fam}: default 1111=${measure(fam, '1111', '"tnum" 0')} 8888=${measure(fam, '8888', '"tnum" 0')} | tnum 1111=${measure(fam, '1111', '"tnum" 1')} 8888=${measure(fam, '8888', '"tnum" 1')}`);
      setTxt(faces.join('\n') + '\n\n' + rows.join('\n'));
      continueRender(h);
    });
  }, [h]);
  return <AbsoluteFill style={{background: '#fff', color: '#000', fontFamily: 'monospace', fontSize: 28, padding: 40}}><pre>{txt}</pre></AbsoluteFill>;
};
