import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Amount } from './Amount';
import { AvatarStack } from './Avatar';
import { avatarColour, initialsOf } from './avatarUtils';
import { BottomTabs } from './BottomTabs';
import { Chip } from './Chip';
import { ChoiceChips } from './ChoiceChips';
import { ErrorState } from './ErrorState';
import { Input } from './Input';

describe('Chip', () => {
  it.each([
    ['pending', 'Waiting'],
    ['waiting', 'Paid, waiting for confirmation'],
    ['confirmed', 'Confirmed'],
    ['rejected', 'Rejected'],
  ] as const)('always shows a word for %s', (status, word) => {
    render(<Chip status={status} />);
    expect(screen.getByText(word)).toBeInTheDocument();
  });
});

describe('Amount', () => {
  it('shows direction as a word, not only colour', () => {
    render(<Amount value={1600} tone="owe" />);
    expect(screen.getByText('You owe')).toBeInTheDocument();
    expect(screen.getByText('Rs 1,600')).toBeInTheDocument();
  });
  it('shows the absolute value', () => {
    render(<Amount value={-5200} tone="owed" />);
    expect(screen.getByText('Rs 5,200')).toBeInTheDocument();
  });
});

describe('Avatar helpers', () => {
  it('builds initials', () => {
    expect(initialsOf('Faizna Ahmed')).toBe('FA');
    expect(initialsOf('zara')).toBe('ZA');
    expect(initialsOf('  ')).toBe('?');
    expect(initialsOf('Muhammad Ali Khan')).toBe('MK');
  });
  it('gives the same colour for the same seed', () => {
    expect(avatarColour('user-1')).toBe(avatarColour('user-1'));
  });
  it('shows +N beyond the limit', () => {
    const people = Array.from({ length: 6 }, (_, i) => ({ id: String(i), name: `P ${i}` }));
    render(<AvatarStack people={people} max={4} />);
    expect(screen.getByText('+2')).toBeInTheDocument();
  });
});

describe('Input', () => {
  it('links the label and shows errors accessibly', () => {
    render(<Input label="Email address" error="Enter a valid email" />);
    const input = screen.getByLabelText('Email address');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a valid email');
  });
  it('toggles password visibility', async () => {
    render(<Input label="Password" type="password" />);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
  });
});

describe('ErrorState', () => {
  it('always offers Retry', async () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe('BottomTabs', () => {
  it('renders the five tabs in order and marks People active on /people', () => {
    render(
      <MemoryRouter initialEntries={['/people']}>
        <BottomTabs hasUnread />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.textContent?.replace('(unread)', '').trim())).toEqual([
      'Home',
      'People',
      'Spending',
      'Inbox',
      'Profile',
    ]);
    expect(screen.getByRole('link', { name: 'People' })).toHaveAttribute('href', '/people');
    expect(screen.getByRole('link', { name: 'People' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('(unread)')).toBeInTheDocument();
  });
});

describe('ChoiceChips', () => {
  const options = [
    { value: 'food', label: 'Food' },
    { value: 'fuel', label: 'Fuel' },
    { value: 'travel', label: 'Travel' },
  ];

  it('keeps wrapping layout by default for other screens', () => {
    render(<ChoiceChips label="Type" options={options} value="food" onChange={vi.fn()} />);
    const group = screen.getByRole('radiogroup', { name: 'Type' });
    expect(group.className).toContain('flex-wrap');
    expect(group.className).not.toContain('overflow-x-auto');
  });

  it('supports scrollable single-row mode with 44px+ chips, trailing action, and scrolling selected chip into view', async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const onChange = vi.fn();

    const { rerender } = render(
      <ChoiceChips
        label="Category"
        scrollable
        options={options}
        value="fuel"
        onChange={onChange}
        trailing={<button type="button">+ Add new</button>}
      />,
    );

    const group = screen.getByRole('radiogroup', { name: 'Category' });
    expect(group.className).toContain('flex-nowrap');
    expect(group.className).toContain('overflow-x-auto');
    const fuelChip = screen.getByRole('radio', { name: 'Fuel' });
    expect(fuelChip.className).toContain('min-h-11');
    expect(group).toContainElement(screen.getByRole('button', { name: '+ Add new' }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    // Arrow key moves selection to next radio chip (skips trailing button) and scrolls into view on rerender
    fuelChip.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('travel');

    rerender(
      <ChoiceChips
        label="Category"
        scrollable
        options={options}
        value="travel"
        onChange={onChange}
        trailing={<button type="button">+ Add new</button>}
      />,
    );
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });
});
