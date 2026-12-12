import { act, render, screen } from '@testing-library/react';
import {
  AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Topbar } from './Topbar';
import { api, setBackendOnline } from '../../services/api';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ signOut: vi.fn() }),
}));

function responseWith(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown = {},
): AxiosResponse {
  return {
    data,
    status,
    statusText: String(status),
    headers: {},
    config,
  };
}

function requestError(
  config: InternalAxiosRequestConfig,
  status: number,
): AxiosError {
  return new AxiosError(
    `Request failed with status code ${status}`,
    'ERR_BAD_RESPONSE',
    config,
    undefined,
    responseWith(config, status),
  );
}

describe('Topbar offline badge', () => {
  afterEach(() => {
    setBackendOnline(true);
    vi.clearAllMocks();
  });

  it('does not render the badge while online', () => {
    setBackendOnline(true);
    render(<Topbar onMenuClick={vi.fn()} />);

    expect(screen.queryByText('Offline')).not.toBeInTheDocument();
  });

  it('renders the badge when offline and hides it after recovery', () => {
    setBackendOnline(false);
    render(<Topbar onMenuClick={vi.fn()} />);

    expect(screen.getByRole('status')).toHaveTextContent('Offline');

    act(() => setBackendOnline(true));
    expect(screen.queryByText('Offline')).not.toBeInTheDocument();
  });

  it('shows the badge after a 5xx and hides it after a successful request', async () => {
    render(<Topbar onMenuClick={vi.fn()} />);
    expect(screen.queryByText('Offline')).not.toBeInTheDocument();

    const failing = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw requestError(config, 503);
    });
    await act(async () => {
      await expect(
        api.get('/offline-5xx', { adapter: failing }),
      ).rejects.toBeTruthy();
    });
    expect(screen.getByRole('status')).toHaveTextContent('Offline');

    const recovering = vi.fn(async (config: InternalAxiosRequestConfig) =>
      responseWith(config, 200, { ok: true }),
    );
    await act(async () => {
      await api.get('/online', { adapter: recovering });
    });
    expect(screen.queryByText('Offline')).not.toBeInTheDocument();
  });

  it('shows the badge after a timeout and hides it after recovery', async () => {
    render(<Topbar onMenuClick={vi.fn()} />);

    const timingOut = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError('timeout', 'ECONNABORTED', config);
    });
    await act(async () => {
      await expect(
        api.get('/offline-timeout', { adapter: timingOut }),
      ).rejects.toBeTruthy();
    });
    expect(screen.getByRole('status')).toHaveTextContent('Offline');

    const recovering = vi.fn(async (config: InternalAxiosRequestConfig) =>
      responseWith(config, 200, {}),
    );
    await act(async () => {
      await api.get('/online', { adapter: recovering });
    });
    expect(screen.queryByText('Offline')).not.toBeInTheDocument();
  });

  it('does not let a canceled in-flight request flip the badge', async () => {
    render(<Topbar onMenuClick={vi.fn()} />);

    const canceled = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError(
        'canceled',
        'ERR_CANCELED',
        config,
        undefined,
        undefined,
      );
    });
    await act(async () => {
      await expect(
        api.get('/canceled', { adapter: canceled }),
      ).rejects.toBeTruthy();
    });

    expect(screen.queryByText('Offline')).not.toBeInTheDocument();
  });
});
