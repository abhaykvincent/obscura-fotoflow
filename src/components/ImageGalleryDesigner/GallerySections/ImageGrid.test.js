import React from 'react';
import { render, screen, act } from '@testing-library/react';
import { LazyRow } from './ImageGrid';

/**
 * Minimal IntersectionObserver stub that lets a test drive intersection
 * changes and inspect the observer lifecycle.
 */
class MockIntersectionObserver {
  static instances = [];

  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.observed = [];
    this.disconnected = false;
    MockIntersectionObserver.instances.push(this);
  }

  observe(element) {
    this.observed.push(element);
  }

  unobserve() {}

  disconnect() {
    this.disconnected = true;
  }

  emit(isIntersecting) {
    this.callback(
      this.observed.map((target) => ({ target, isIntersecting })),
      this
    );
  }
}

const originalIntersectionObserver = global.IntersectionObserver;

beforeEach(() => {
  MockIntersectionObserver.instances = [];
  global.IntersectionObserver = MockIntersectionObserver;
});

afterEach(() => {
  global.IntersectionObserver = originalIntersectionObserver;
});

const renderRow = () =>
  render(
    <LazyRow height={120}>
      <div data-testid="photo">photo</div>
    </LazyRow>
  );

const emitIntersection = (index, isIntersecting) => {
  act(() => {
    MockIntersectionObserver.instances[index].emit(isIntersecting);
  });
};

describe('LazyRow', () => {
  it('reserves the row height before its children mount', () => {
    renderRow();

    expect(screen.getByTestId('image-grid-row')).toHaveStyle({ minHeight: '120px' });
    expect(screen.queryByTestId('photo')).not.toBeInTheDocument();
  });

  it('mounts its children when the row approaches the viewport', () => {
    renderRow();

    emitIntersection(0, true);

    expect(screen.getByTestId('photo')).toBeInTheDocument();
  });

  it('keeps children mounted after the row scrolls back out of view', () => {
    renderRow();

    emitIntersection(0, true);
    emitIntersection(0, false);

    // Re-mounting here is what recreated every <img> and replayed the entrance
    // animation, causing the visible photo flicker while scrolling.
    expect(screen.getByTestId('photo')).toBeInTheDocument();
  });

  it('stops observing once the row has mounted', () => {
    renderRow();

    emitIntersection(0, true);

    expect(MockIntersectionObserver.instances[0].disconnected).toBe(true);
  });
});
