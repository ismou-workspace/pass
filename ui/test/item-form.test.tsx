import {
  DEFAULT_GENERATOR_OPTIONS,
  emptyItemContent,
  type ItemContent,
  type ItemType,
} from '@ismou-workspace/pass-contracts/vault';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ItemForm } from '../src';

function form(type: ItemType) {
  const onSubmit = vi.fn<(content: ItemContent, vaultId: string) => void>();
  render(
    <ItemForm
      id="item"
      initial={emptyItemContent(type)}
      vaults={[]}
      vaultId="vault"
      onSubmit={onSubmit}
      generator={{
        options: DEFAULT_GENERATOR_OPTIONS,
        onOptionsChange: () => {},
        language: 'en',
      }}
    />,
  );
  const write = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const submit = () => fireEvent.submit(document.getElementById('item') as HTMLFormElement);
  return { onSubmit, write, submit };
}

describe('ItemForm', () => {
  it('names the title after the site it is for, and says so in its placeholder', () => {
    form('login');
    expect(screen.getByPlaceholderText('Leave empty to use the site’s name')).toBeDefined();
    form('note');
    expect(screen.getByPlaceholderText('Cellar door code')).toBeDefined();
  });

  it('names a login after its site when no title is written', () => {
    const { onSubmit, write, submit } = form('login');
    write('Site', 'https://login.example.com/in');
    submit();
    expect(onSubmit.mock.calls[0]?.[0].title).toBe('Example');
  });

  it('asks for a title, a month, a year and a setup key that works', () => {
    const card = form('card');
    card.write('Expiry month', '13');
    card.write('Expiry year', '28');
    card.submit();
    expect(screen.getByText('Enter a title.')).toBeDefined();
    expect(screen.getByText('Enter a month from 01 to 12.')).toBeDefined();
    expect(screen.getByText('Enter a 4-digit year.')).toBeDefined();
    expect(card.onSubmit).not.toHaveBeenCalled();
  });

  it('refuses a setup key that makes no code', () => {
    const { onSubmit, write, submit } = form('login');
    write('Title', 'Town Hall');
    write('Setup key', '0189');
    submit();
    expect(screen.getByText('This isn’t a valid setup key.')).toBeDefined();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
