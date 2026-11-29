import {
    BackendNotConnectedError,
    migrationsService,
} from './migrations.service';
import { MIGRATIONS } from './migrations.config';

describe('migrationsService', () => {
    it('reports backend as disconnected in mock mode', () => {
        expect(migrationsService.isBackendConnected()).toBe(false);
    });

    it('returns configured migrations with latest run info', async () => {
        const list = await migrationsService.getMigrations();

        expect(list).toHaveLength(MIGRATIONS.length);
        expect(list[0]).toMatchObject({
            id: 'project-storage-unit-v1',
            name: 'Project storage unit normalization',
            version: 1,
            scope: 'projects',
            backendConnected: false,
        });
        expect(list[0].latestRun).toBeTruthy();
    });

    it('returns run history for a migration', async () => {
        const runs = await migrationsService.getRuns('project-storage-unit-v1');

        expect(runs.length).toBeGreaterThan(0);
        expect(runs[0].migrationId).toBe('project-storage-unit-v1');
    });

    it('generates a simulated preview without mutating data', async () => {
        const preview = await migrationsService.preview('project-storage-unit-v1');

        expect(preview.migrationId).toBe('project-storage-unit-v1');
        expect(preview.simulated).toBe(true);
        expect(typeof preview.affected).toBe('number');
    });

    it('rejects start and retry when backend is not connected', async () => {
        await expect(
            migrationsService.start('project-storage-unit-v1')
        ).rejects.toThrow(BackendNotConnectedError);

        await expect(
            migrationsService.retry('run-project-storage-unit-002')
        ).rejects.toThrow(BackendNotConnectedError);
    });
});
