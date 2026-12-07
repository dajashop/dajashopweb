import { useLayoutEffect, useRef } from 'react';

function balancedColumns(cards, gap) {
  const heights = [0, 0];
  const columns = [];
  let bestColumns;
  let smallestDifference = Infinity;

  // At most seven catalog groups. Try every valid split, keeping catalog order in each column.
  function place(index) {
    if (index === cards.length) {
      const difference = Math.abs(heights[0] - heights[1]);
      if (difference < smallestDifference) {
        smallestDifference = difference;
        bestColumns = [...columns];
      }
      return;
    }
    const { id, height } = cards[index];
    for (const column of [0, 1]) {
      if ((id === 'general' && column !== 0) || (id === 'functions' && column !== 1)) continue;
      const previousHeight = heights[column];
      heights[column] = previousHeight + (previousHeight ? gap : 0) + height;
      columns[index] = column;
      place(index + 1);
      heights[column] = previousHeight;
    }
  }
  place(0);
  return bestColumns;
}

export default function useWatchSpecLayout(groupIds) {
  const gridRef = useRef(null);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || !groupIds || grid.childElementCount < 2) return;
    const desktop = window.matchMedia('(min-width: 1280px)');
    const elements = Array.from(grid.children);
    function arrange() {
      if (!desktop.matches || !grid.clientWidth) return;
      const gap = parseFloat(getComputedStyle(grid).rowGap);
      const cards = elements.map(element => ({
        id: element.dataset.specGroup,
        height: element.getBoundingClientRect().height,
      }));
      const columns = balancedColumns(cards, gap);
      const nextTop = [0, 0];
      elements.forEach((element, index) => {
        const column = columns[index];
        element.style.setProperty('--spec-column', String(column + 1));
        element.style.setProperty('--spec-top', nextTop[column] + 'px');
        nextTop[column] += cards[index].height + gap;
      });
      grid.dataset.balanced = '';
    }
    arrange();
    // Observe the cards themselves so newly visible tabs, translated text and font changes are measured.
    const observer = new ResizeObserver(arrange);
    elements.forEach(element => observer.observe(element, { box: 'border-box' }));
    desktop.addEventListener('change', arrange);
    return () => {
      observer.disconnect();
      desktop.removeEventListener('change', arrange);
      delete grid.dataset.balanced;
    };
  }, [groupIds]);
  return gridRef;
}
