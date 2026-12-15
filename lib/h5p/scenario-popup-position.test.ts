import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isInsideStage, placePopup } from './scenario-popup-position';

const STAGE = { width: 900, height: 600 };
const CARD = { width: 340, height: 280 };

describe('placePopup', () => {
  it('prefers the right of the marker and centres on it', () => {
    const p = placePopup({ anchor: { x: 200, y: 300 }, stage: STAGE, popup: CARD });
    assert.equal(p.side, 'right');
    assert.equal(p.left, 200 + 18 + 12);
    assert.equal(p.top, 300 - 140);
    assert.equal(p.maxHeight, null);
    assert.ok(isInsideStage(p, CARD.height, STAGE));
  });

  it('flips to the left when there is no room on the right', () => {
    const p = placePopup({ anchor: { x: 800, y: 300 }, stage: STAGE, popup: CARD });
    assert.equal(p.side, 'left');
    assert.equal(p.left, 800 - 18 - 12 - 340);
    assert.ok(isInsideStage(p, CARD.height, STAGE));
  });

  it('goes below, then above, when neither side has room', () => {
    const wideCard = { width: 520, height: 200 };
    const below = placePopup({ anchor: { x: 450, y: 100 }, stage: STAGE, popup: wideCard });
    assert.equal(below.side, 'bottom');
    assert.ok(below.top > 100);
    const above = placePopup({ anchor: { x: 450, y: 520 }, stage: STAGE, popup: wideCard });
    assert.equal(above.side, 'top');
    assert.ok(above.top + 200 < 520);
    assert.ok(isInsideStage(below, 200, STAGE) && isInsideStage(above, 200, STAGE));
  });

  it('never leaves the stage, wherever the marker is', () => {
    for (const x of [0, 5, 100, 450, 850, 900]) {
      for (const y of [0, 5, 150, 300, 580, 600]) {
        const p = placePopup({ anchor: { x, y }, stage: STAGE, popup: CARD });
        assert.ok(isInsideStage(p, CARD.height, STAGE), `x=${x} y=${y} ${JSON.stringify(p)}`);
      }
    }
  });

  it('keeps the arrow on the card edge and pointing at the marker', () => {
    const p = placePopup({ anchor: { x: 200, y: 100 }, stage: STAGE, popup: CARD });
    assert.equal(p.side, 'right');
    // Marker is 100px below the card top at most; arrow stays within the card.
    assert.ok(p.arrowOffset >= 14 && p.arrowOffset <= CARD.height - 14);
    assert.equal(p.arrowOffset, 100 - p.top);
    const corner = placePopup({ anchor: { x: 2, y: 2 }, stage: STAGE, popup: CARD });
    assert.ok(corner.arrowOffset >= 14);
  });

  it('shrinks and scrolls inside a short stage instead of clipping', () => {
    const short = { width: 900, height: 220 };
    const p = placePopup({ anchor: { x: 300, y: 110 }, stage: short, popup: { width: 340, height: 500 } });
    assert.ok(p.maxHeight !== null && p.maxHeight <= short.height - 16);
    assert.ok(isInsideStage(p, 500, short));
  });

  it('spans the stage on a narrow screen, above or below the marker', () => {
    const phone = { width: 360, height: 420 };
    const low = placePopup({ anchor: { x: 60, y: 90 }, stage: phone, popup: { width: 340, height: 220 } });
    assert.equal(low.side, 'bottom');
    assert.equal(low.left, 8);
    assert.equal(low.width, 344);
    const high = placePopup({ anchor: { x: 300, y: 360 }, stage: phone, popup: { width: 340, height: 220 } });
    assert.equal(high.side, 'top');
    assert.ok(isInsideStage(low, 220, phone) && isInsideStage(high, 220, phone));
  });

  it('on a phone a tall card scrolls inside the stage, never past it', () => {
    const phone = { width: 360, height: 300 };
    const p = placePopup({ anchor: { x: 180, y: 150 }, stage: phone, popup: { width: 340, height: 700 } });
    assert.ok(p.maxHeight !== null);
    assert.ok(isInsideStage(p, 700, phone));
  });

  it('records where the card should grow from', () => {
    const p = placePopup({ anchor: { x: 200, y: 300 }, stage: STAGE, popup: CARD });
    assert.equal(p.origin.x, 0);
    assert.equal(p.origin.y, 140);
  });

  it('tolerates a degenerate stage', () => {
    const p = placePopup({ anchor: { x: 0, y: 0 }, stage: { width: 0, height: 0 }, popup: CARD });
    assert.ok(Number.isFinite(p.left) && Number.isFinite(p.top) && Number.isFinite(p.width));
  });
});
