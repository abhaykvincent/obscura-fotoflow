/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SelectionSubmitConfirm from './SelectionSubmitConfirm';

describe('SelectionSubmitConfirm', () => {
  test('warns that submission needs photographer approval to change', () => {
    render(
      <SelectionSubmitConfirm
        selectedCount={12}
        limit={20}
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );

    const dialog = screen.getByTestId('selection-submit-confirm');
    expect(dialog).toHaveTextContent('You are about to send 12 of 20 selected photos');
    expect(dialog).toHaveTextContent(/requires a re-selection request/i);
    expect(dialog).toHaveTextContent(/photographer's approval/i);
  });

  test('calls onCancel without submitting', () => {
    const onCancel = jest.fn();
    const onConfirm = jest.fn();
    render(
      <SelectionSubmitConfirm
        selectedCount={3}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByText('Keep Editing'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('calls onConfirm when submitting', () => {
    const onConfirm = jest.fn();
    render(
      <SelectionSubmitConfirm selectedCount={1} onCancel={() => {}} onConfirm={onConfirm} />,
    );

    expect(screen.getByTestId('selection-submit-confirm')).toHaveTextContent('1 selected photo');
    fireEvent.click(screen.getByText('Confirm & Submit'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('disables actions while submitting', () => {
    render(
      <SelectionSubmitConfirm
        selectedCount={2}
        onCancel={() => {}}
        onConfirm={() => {}}
        submitting
      />,
    );

    expect(screen.getByText('Submitting…')).toBeDisabled();
    expect(screen.getByText('Keep Editing')).toBeDisabled();
  });
});
