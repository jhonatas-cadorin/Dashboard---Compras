import { useState, useEffect, useRef, useCallback } from 'react';

export interface UseVirtualScrollOptions {
  count: number;
  rowHeight?: number;
  overscan?: number;
}

export interface UseVirtualScrollResult {
  containerRef: (node: HTMLDivElement | null) => void;
  scrollTop: number;
  containerHeight: number;
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
  totalHeight: number;
  renderedCount: number;
  isVirtualActive: boolean;
  scrollToTop: () => void;
  scrollToIndex: (index: number) => void;
}

interface VirtualRangeState {
  startIndex: number;
  endIndex: number;
  isScrolledDown: boolean;
}

function computeRange(
  scrollTop: number,
  containerHeight: number,
  count: number,
  rowHeight: number,
  overscan: number
): VirtualRangeState {
  if (count <= 0) {
    return { startIndex: 0, endIndex: 0, isScrolledDown: false };
  }
  const totalHeight = count * rowHeight;
  const effectiveScrollTop = Math.max(0, Math.min(scrollTop, Math.max(0, totalHeight - containerHeight)));
  const visibleCount = Math.ceil(containerHeight / rowHeight);
  const firstVisible = Math.floor(effectiveScrollTop / rowHeight);
  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(count, Math.max(startIndex, firstVisible + visibleCount + overscan));
  return {
    startIndex,
    endIndex,
    isScrolledDown: effectiveScrollTop > 200,
  };
}

/**
 * High-performance virtual scrolling hook for tables and lists.
 * Only triggers React re-renders when the visible row window (startIndex/endIndex)
 * or scroll-to-top threshold actually changes, eliminating 60fps per-pixel re-renders.
 */
export function useVirtualScroll({
  count,
  rowHeight = 52,
  overscan = 8
}: UseVirtualScrollOptions): UseVirtualScrollResult {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const elRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef(0);
  const containerHeightRef = useRef(620);
  const countRef = useRef(count);
  const rowHeightRef = useRef(rowHeight);
  const overscanRef = useRef(overscan);

  countRef.current = count;
  rowHeightRef.current = rowHeight;
  overscanRef.current = overscan;

  const [range, setRange] = useState<VirtualRangeState>(() =>
    computeRange(0, 620, count, rowHeight, overscan)
  );

  const syncRange = useCallback((nextScrollTop: number, nextHeight: number) => {
    scrollTopRef.current = nextScrollTop;
    containerHeightRef.current = nextHeight;
    const next = computeRange(
      nextScrollTop,
      nextHeight,
      countRef.current,
      rowHeightRef.current,
      overscanRef.current
    );
    setRange((prev) => {
      if (
        prev.startIndex === next.startIndex &&
        prev.endIndex === next.endIndex &&
        prev.isScrolledDown === next.isScrolledDown
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    elRef.current = node;
    setContainerEl(node);
  }, []);

  useEffect(() => {
    const el = containerEl;
    if (!el) return;

    const initialHeight = el.clientHeight > 0 ? el.clientHeight : containerHeightRef.current;
    syncRange(el.scrollTop, initialHeight);

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (elRef.current) {
          syncRange(elRef.current.scrollTop, containerHeightRef.current);
        }
      });
    };

    el.addEventListener('scroll', handleScroll, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0 && Math.abs(entry.contentRect.height - containerHeightRef.current) > 4) {
          syncRange(el.scrollTop, entry.contentRect.height);
        }
      }
    });
    resizeObserver.observe(el);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', handleScroll);
      resizeObserver.disconnect();
    };
  }, [containerEl, syncRange]);

  // Recompute window when count or rowHeight changes and clamp scrollTop
  useEffect(() => {
    const maxScroll = Math.max(0, count * rowHeight - containerHeightRef.current);
    let currentScroll = elRef.current ? elRef.current.scrollTop : scrollTopRef.current;
    if (currentScroll > maxScroll) {
      currentScroll = maxScroll;
      if (elRef.current) {
        elRef.current.scrollTop = maxScroll;
      }
    }
    syncRange(currentScroll, containerHeightRef.current);
  }, [count, rowHeight, overscan, syncRange]);

  const totalHeight = count * rowHeight;
  const startIndex = Math.min(range.startIndex, count);
  const endIndex = Math.min(range.endIndex, count);
  const topSpacerHeight = startIndex * rowHeight;
  const bottomSpacerHeight = Math.max(0, (count - endIndex) * rowHeight);
  const renderedCount = Math.max(0, endIndex - startIndex);
  const isVirtualActive = count > renderedCount;

  const scrollToTop = useCallback(() => {
    if (elRef.current) {
      elRef.current.scrollTop = 0;
    }
    syncRange(0, containerHeightRef.current);
  }, [syncRange]);

  const scrollToIndex = useCallback((index: number) => {
    const maxScroll = Math.max(0, countRef.current * rowHeightRef.current - containerHeightRef.current);
    const targetScroll = Math.max(0, Math.min(index * rowHeightRef.current, maxScroll));
    if (elRef.current) {
      elRef.current.scrollTop = targetScroll;
    }
    syncRange(targetScroll, containerHeightRef.current);
  }, [syncRange]);

  return {
    containerRef,
    scrollTop: range.isScrolledDown ? 201 : 0,
    containerHeight: containerHeightRef.current,
    startIndex,
    endIndex,
    topSpacerHeight,
    bottomSpacerHeight,
    totalHeight,
    renderedCount,
    isVirtualActive,
    scrollToTop,
    scrollToIndex
  };
}
