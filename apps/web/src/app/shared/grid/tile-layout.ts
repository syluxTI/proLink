import type { TileSize } from '../../core/api/trailer.types';

export interface TilePlacement {
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
}

export const COLUMN_RESOLUTION = 2;

const SPANS: Record<TileSize, { cols: number; rows: number }> = {
  S: { cols: 1, rows: 1 },
  W: { cols: 2, rows: 1 },
  T: { cols: 1, rows: 2 },
  L: { cols: 2, rows: 2 },
};

export function centeredTileLayout<T extends { id: string; tileSize: TileSize }>(items: readonly T[], cols: number): Map<string, TilePlacement> {
  const columns = Math.max(1, cols);
  const grid: boolean[][] = [];
  const placed: { id: string; col: number; row: number; colSpan: number; rowSpan: number }[] = [];

  const rowAt = (row: number): boolean[] => {
    while (grid.length <= row) grid.push(new Array<boolean>(columns).fill(false));
    return grid[row]!;
  };
  const fits = (row: number, col: number, colSpan: number, rowSpan: number): boolean => {
    for (let r = row; r < row + rowSpan; r++) {
      const cells = rowAt(r);
      for (let c = col; c < col + colSpan; c++) if (cells[c]) return false;
    }
    return true;
  };

  for (const item of items) {
    const span = SPANS[item.tileSize] ?? SPANS.S;
    const colSpan = Math.min(span.cols, columns);
    const rowSpan = span.rows;
    let row = 0;
    let col = 0;
    for (;;) {
      if (fits(row, col, colSpan, rowSpan)) break;
      col += 1;
      if (col + colSpan > columns) {
        col = 0;
        row += 1;
      }
    }
    for (let r = row; r < row + rowSpan; r++) {
      const cells = rowAt(r);
      for (let c = col; c < col + colSpan; c++) cells[c] = true;
    }
    placed.push({ id: item.id, col, row, colSpan, rowSpan });
  }

  const parent = grid.map((_, index) => index);
  const find = (row: number): number => {
    let current = row;
    while (parent[current] !== current) current = parent[current]!;
    return current;
  };
  const join = (a: number, b: number): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[Math.max(rootA, rootB)] = Math.min(rootA, rootB);
  };
  for (const tile of placed) {
    for (let r = tile.row + 1; r < tile.row + tile.rowSpan; r++) join(tile.row, r);
  }

  const shiftByGroup = new Map<number, number>();
  const narrow = (group: number, value: number): void => {
    const current = shiftByGroup.get(group);
    shiftByGroup.set(group, current === undefined ? value : Math.min(current, value));
  };
  grid.forEach((cells, row) => {
    const free = cells.reduce((total, taken) => (taken ? total : total + 1), 0);
    narrow(find(row), Math.floor((free * COLUMN_RESOLUTION) / 2));
  });
  for (const tile of placed) {
    narrow(find(tile.row), (columns - (tile.col + tile.colSpan)) * COLUMN_RESOLUTION);
  }

  const layout = new Map<string, TilePlacement>();
  for (const tile of placed) {
    const shift = Math.max(0, shiftByGroup.get(find(tile.row)) ?? 0);
    layout.set(tile.id, {
      col: tile.col * COLUMN_RESOLUTION + shift + 1,
      row: tile.row + 1,
      colSpan: tile.colSpan * COLUMN_RESOLUTION,
      rowSpan: tile.rowSpan,
    });
  }
  return layout;
}
