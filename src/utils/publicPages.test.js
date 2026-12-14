import { isMadeWithFotoFlowPage } from './publicPages';

describe('isMadeWithFotoFlowPage', () => {
  test('matches smart gallery, public share and selection routes', () => {
    expect(isMadeWithFotoFlowPage('/mystudio/smart-gallery/project-1')).toBe(true);
    expect(isMadeWithFotoFlowPage('/mystudio/smart-gallery/project-1/collection-1')).toBe(true);
    expect(isMadeWithFotoFlowPage('/mystudio/share/project-1')).toBe(true);
    expect(isMadeWithFotoFlowPage('/mystudio/selection/project-1')).toBe(true);
    expect(isMadeWithFotoFlowPage('/mystudio/selection/project-1/gallery/gallery-1/collection-1')).toBe(true);
    expect(isMadeWithFotoFlowPage('/mystudio/selection/project-1/pin')).toBe(true);
  });

  test('does not match studio workspace or other public routes', () => {
    expect(isMadeWithFotoFlowPage('/mystudio/home')).toBe(false);
    expect(isMadeWithFotoFlowPage('/mystudio/gallery/project-1')).toBe(false);
    expect(isMadeWithFotoFlowPage('/mystudio/project/project-1')).toBe(false);
    expect(isMadeWithFotoFlowPage('/login')).toBe(false);
    expect(isMadeWithFotoFlowPage('/')).toBe(false);
    expect(isMadeWithFotoFlowPage('')).toBe(false);
  });

  test('does not match when a segment name appears in the studio name or later in the path', () => {
    expect(isMadeWithFotoFlowPage('/selection/home')).toBe(false);
    expect(isMadeWithFotoFlowPage('/mystudio/home/selection')).toBe(false);
  });
});
