import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';

function renderWithRouter(ui: React.ReactElement) {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
}

describe('Button Component', () => {
  it('renders with text', () => {
    renderWithRouter(<Button>Click me</Button>);
    expect(screen.getByRole('button', { name: 'Click me' })).toBeInTheDocument();
  });

  it('shows spinner when loading', () => {
    renderWithRouter(<Button isLoading>Submit</Button>);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('applies variant classes', () => {
    renderWithRouter(<Button variant="danger">Delete</Button>);
    const btn = screen.getByRole('button', { name: 'Delete' });
    expect(btn.className).toContain('bg-danger-600');
  });
});

describe('Input Component', () => {
  it('renders with label', () => {
    renderWithRouter(<Input label="Email" id="email" />);
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('shows error message', () => {
    renderWithRouter(<Input label="Email" id="email" error="Required" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
  });

  it('marks input as invalid when error present', () => {
    renderWithRouter(<Input label="Email" id="email" error="Invalid" />);
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Card Component', () => {
  it('renders children', () => {
    renderWithRouter(<Card>Content</Card>);
    expect(screen.getByText('Content')).toBeInTheDocument();
  });
});

describe('Alert Component', () => {
  it('renders with role alert', () => {
    renderWithRouter(<Alert variant="error">Something went wrong</Alert>);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
  });

  it('renders title when provided', () => {
    renderWithRouter(
      <Alert variant="success" title="Done">
        Task completed
      </Alert>,
    );
    expect(screen.getByText('Done')).toBeInTheDocument();
  });
});

describe('Badge Component', () => {
  it('renders text', () => {
    renderWithRouter(<Badge variant="success">Active</Badge>);
    expect(screen.getByText('Active')).toBeInTheDocument();
  });
});

describe('Spinner Component', () => {
  it('has status role for accessibility', () => {
    renderWithRouter(<Spinner />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('has screen reader text', () => {
    renderWithRouter(<Spinner label="Loading data" />);
    expect(screen.getByText('Loading data')).toBeInTheDocument();
  });
});
