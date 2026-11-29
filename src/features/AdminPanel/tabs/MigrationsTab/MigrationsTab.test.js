import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MigrationsTab } from './MigrationsTab';

describe('MigrationsTab', () => {
    it('renders the migration list and backend-disconnected notice', async () => {
        render(<MigrationsTab />);

        expect(screen.getByText(/loading migrations/i)).toBeInTheDocument();

        expect(
            await screen.findByText('Project storage unit normalization')
        ).toBeInTheDocument();
        expect(screen.getByText(/backend not connected/i)).toBeInTheDocument();

        const runButton = screen.getByRole('button', { name: /run migration/i });
        expect(runButton).toBeDisabled();
    });

    it('supports searching and status filtering', async () => {
        render(<MigrationsTab />);

        await screen.findByText('Project storage unit normalization');

        const searchInput = screen.getByPlaceholderText(/search migrations/i);
        fireEvent.change(searchInput, { target: { value: 'non-existent' } });
        expect(
            screen.getByText(/no migrations match your filters/i)
        ).toBeInTheDocument();

        fireEvent.change(searchInput, { target: { value: '' } });
        expect(
            screen.getByText('Project storage unit normalization')
        ).toBeInTheDocument();
    });

    it('opens preview dialog and keeps start disabled when backend is disconnected', async () => {
        render(<MigrationsTab />);

        await screen.findByText('Project storage unit normalization');

        fireEvent.click(screen.getByRole('button', { name: /preview/i }));

        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        await waitFor(() => {
            expect(
                screen.getByRole('button', { name: /confirm & start migration/i })
            ).toBeDisabled();
        });
    });

    it('opens details dialog with run history', async () => {
        render(<MigrationsTab />);

        await screen.findByText('Project storage unit normalization');

        fireEvent.click(screen.getByRole('button', { name: /view details/i }));

        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(await screen.findByText(/run history/i)).toBeInTheDocument();
    });
});
