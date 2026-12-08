import { isMainPage } from './navigationPages';

describe('isMainPage', () => {
  test.each([
    ['/studio/home', true],
    ['/studio/projects', true],
    ['/studio/storage', true],
    ['/studio/settings', true],
    ['/studio/subscription/history', true],
    ['/studio/portfolio-editor', true],
    ['/admin', true],
    ['/admin/studio/studio', true],
    ['/search', true],
    ['/studio/project/abc123', false],
    ['/studio/gallery/abc123', false],
    ['/studio/gallery/abc123/collection-1', false],
    ['/studio/invitation-creator/abc123', false],
    ['/studio', false],
    ['/', false],
    ['', false],
  ])('%s -> %s', (pathname, expected) => {
    expect(isMainPage(pathname)).toBe(expected);
  });

  test('ignores casing and trailing slashes', () => {
    expect(isMainPage('/Studio/Home/')).toBe(true);
    expect(isMainPage('/Studio/Project/abc123/')).toBe(false);
  });
});
