import React, { Suspense } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ScrollAnimationManager from '../../components/common/ScrollAnimationManager';
import { ScrollReveal } from '../../components/common/ScrollReveal';
import lazyWithRetry from '../../utils/lazyWithRetry';

describe('Rendering, Lazy Loading & Visibility Reliability', () => {
  beforeEach(() => {
    document.documentElement.className = '';
    document.body.innerHTML = '';
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ScrollAnimationManager never hides full-page #life-at-thinkwires wrapper or leaves elements stuck when IO is missing', () => {
    const originalIO = globalThis.IntersectionObserver;
    delete globalThis.IntersectionObserver;

    const { unmount } = render(
      <MemoryRouter initialEntries={['/life-at-thinkwires']}>
        <ScrollAnimationManager />
        <main>
          <section id="life-at-thinkwires" className="TW-LifePage-root tw-scroll-reveal">
            <h1>Life at Thinkwires</h1>
          </section>
        </main>
      </MemoryRouter>
    );

    const section = document.getElementById('life-at-thinkwires');
    expect(document.documentElement.classList.contains('tw-scroll-anim-ready')).toBe(false);
    expect(section.classList.contains('tw-scroll-reveal')).toBe(false);
    expect(section.classList.contains('tw-revealed-done')).toBe(true);

    unmount();
    globalThis.IntersectionObserver = originalIO;
  });

  it('ScrollAnimationManager reveals tall sections (>1.8x viewport) and #life-at-thinkwires immediately even with IO active', () => {
    vi.useFakeTimers();

    const { unmount } = render(
      <MemoryRouter initialEntries={['/life-at-thinkwires']}>
        <ScrollAnimationManager />
        <main>
          <section id="life-at-thinkwires" className="TW-LifePage-root">
            <div>Full Page Content</div>
          </section>
          <section className="Capabilities-section">
            <div>Capabilities</div>
          </section>
        </main>
      </MemoryRouter>
    );

    const capSection = document.querySelector('.Capabilities-section');
    vi.spyOn(capSection, 'getBoundingClientRect').mockReturnValue({
      top: 1200,
      bottom: 4200,
      height: 3000,
      left: 0,
      right: 1200,
      width: 1200,
    });

    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(document.getElementById('life-at-thinkwires').classList.contains('tw-revealed-done')).toBe(true);
    expect(capSection.classList.contains('tw-revealed-done')).toBe(true);

    unmount();
    vi.useRealTimers();
  });

  it('ScrollReveal renders children reliably', () => {
    render(
      <ScrollReveal direction="up" amount={0.15}>
        <p>Visible Section Content</p>
      </ScrollReveal>
    );

    expect(screen.getByText('Visible Section Content')).toBeInTheDocument();
  });

  it('lazyWithRetry retries transient dynamic import failures and resolves', async () => {
    let attempts = 0;
    const LazyComp = lazyWithRetry(async () => {
      attempts += 1;
      if (attempts < 2) {
        throw new Error('Failed to fetch dynamically imported module');
      }
      return { default: () => <div>Recovered Lazy Component</div> };
    });

    render(
      <Suspense fallback={<div>Loading...</div>}>
        <LazyComp />
      </Suspense>
    );

    expect(await screen.findByText('Recovered Lazy Component')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});
