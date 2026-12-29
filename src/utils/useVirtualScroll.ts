import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';

export interface UseVirtualScrollOptions {
  count: number;
  rowHeight?: number;
  overscan?: number;
}

export interface UseVirtualScrollResult {
  containerRef: React.RefObject<HTMLDivElement | null>;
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

/**
 * High-performance virtual scrolling hook for tables and lists.
 * Renders only visible rows + overscan buffer to optimize DOM performance
 * when handling large ERP inventory datasets.
 */
export function useVirtualScroll({
  count,
  rowHeight = 52,
  overscan = 8
}: UseVirtualScrollOptions): UseVirtualScrollResult {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(620);

  // Set up scroll and resize listeners with requestAnimationFrame
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (el.clientHeight > 0) {
      setContainerHeight(el.clientHeight);
    }

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (el) {
          setScrollTop(el.scrollTop);
        }
      });
    };

    el.addEventListener('scroll', handleScroll, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setContainerHeight(entry.contentRect.height);
        }
      }
    });
    resizeObserver.observe(el);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', handleScroll);
      resizeObserver.disconnect();
    };
  }, []);

  // Guard against scroll position pointing past totalHeight when count shrinks
  useEffect(() => {
    if (containerRef.current) {
      const maxScroll = Math.max(0, count * rowHeight - containerHeight);
      if (containerRef.current.scrollTop > maxScroll) {
        containerRef.current.scrollTop = maxScroll;
        setScrollTop(maxScroll);
      }
    }
  }, [count, rowHeight, containerHeight]);

  const totalHeight = count * rowHeight;

  const { startIndex, endIndex } = useMemo(() => {
    if (count <= 0) return { startIndex: 0, endIndex: 0 };

    const effectiveScrollTop = Math.max(0, Math.min(scrollTop, Math.max(0, totalHeight - containerHeight)));
    const visibleCount = Math.ceil(containerHeight / rowHeight);

    const rawStart = Math.floor(effectiveScrollTop / rowHeight) - overscan;
    const start = Math.max(0, rawStart);

    const rawEnd = Math.floor(effectiveScrollTop / rowHeight) + visibleCount + overscan;
    const end = Math.min(count, Math.max(start, rawEnd));

    return { startIndex: start, endIndex: end };
  }, [count, rowHeight, overscan, scrollTop, containerHeight, totalHeight]);

  const topSpacerHeight = startIndex * rowHeight;
  const bottomSpacerHeight = Math.max(0, (count - endIndex) * rowHeight);
  const renderedCount = Math.max(0, endIndex - startIndex);
  const isVirtualActive = count > renderedCount;

  const scrollToTop = useCallback(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, []);

  const scrollToIndex = useCallback((index: number) => {
    if (containerRef.current) {
      const targetScroll = Math.max(0, Math.min(index * rowHeight, totalHeight - containerHeight));
      containerRef.current.scrollTop = targetScroll;
      setScrollTop(targetScroll);
    }
  }, [rowHeight, totalHeight, containerHeight]);

  return {
    containerRef,
    scrollTop,
    containerHeight,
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
