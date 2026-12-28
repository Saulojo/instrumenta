import { act, renderHook } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultProcessView, processViewStorageKey, useProcessView } from './processView';

vi.mock('../../scene/support', () => ({ supports3d: () => true }));

beforeEach(() => window.localStorage.clear());

describe('useProcessView', () => {
  it('abre em 2D até a pessoa escolher (o 3D vira o padrão na Etapa 14F)', () => {
    expect(defaultProcessView).toBe('2d');
    expect(renderHook(useProcessView).result.current.view).toBe('2d');
  });

  it('guarda a escolha neste navegador', () => {
    const first = renderHook(useProcessView);
    act(() => first.result.current.setView('3d'));
    expect(first.result.current.view).toBe('3d');
    expect(renderHook(useProcessView).result.current.view).toBe('3d');
  });

  it('ignora um valor guardado que não existe', () => {
    window.localStorage.setItem(processViewStorageKey, '4d');
    expect(renderHook(useProcessView).result.current.view).toBe('2d');
  });

  it('Alt+2 e Alt+3 trocam a vista, e as outras teclas não', () => {
    const { result } = renderHook(useProcessView);
    fireEvent.keyDown(window, { code: 'Digit3' });
    expect(result.current.view).toBe('2d');
    fireEvent.keyDown(window, { code: 'Digit3', altKey: true });
    expect(result.current.view).toBe('3d');
    fireEvent.keyDown(window, { code: 'Digit2', altKey: true });
    expect(result.current.view).toBe('2d');
  });
});
