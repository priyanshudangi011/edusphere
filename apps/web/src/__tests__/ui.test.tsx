import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import LoginPage from '../app/login/page';
import { Providers } from '../components/Providers';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/login',
}));

describe('EduSphere Frontend Components', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('renders login page with all 5 synthetic role quick-switch buttons', () => {
    render(
      <Providers>
        <LoginPage />
      </Providers>
    );

    expect(screen.getByText('Role-Based Workspace Access')).toBeInTheDocument();
    expect(screen.getByText('Learner')).toBeInTheDocument();
    expect(screen.getByText('Instructor')).toBeInTheDocument();
    expect(screen.getByText('Course Author')).toBeInTheDocument();
    expect(screen.getByText('Assessor')).toBeInTheDocument();
    expect(screen.getByText('Administrator')).toBeInTheDocument();
  });
});
