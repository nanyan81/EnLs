import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { EnlsService } from '../../domain/enlsService';
import { systemClock, TtsPort } from '../../domain/ports';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';
import { ReviewScreen } from '../ReviewScreen';

describe('ReviewScreen', () => {
  let db: NodeSqliteAdapter;
  let service: EnlsService;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    service = new EnlsService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('hides German noun article on front, evaluates der/die/das tap, and advances after rating', async () => {
    const onFinish = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <ReviewScreen service={service} languageTrack="de" onFinish={onFinish} />
    );

    // First German starter entry is Apfel (der)
    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Apfel');
    });
    expect(getByTestId('article-choice-row')).toBeTruthy();
    expect(queryByTestId('rating-buttons-row')).toBeNull();

    await fireEvent.press(getByTestId('article-btn-der'));

    await waitFor(() => {
      expect(getByTestId('card-back')).toBeTruthy();
    });
    expect(getByTestId('revealed-term-with-article').props.children.join('')).toBe('der Apfel');
    expect(getByTestId('article-feedback-banner')).toBeTruthy();
    expect(getByTestId('rating-buttons-row')).toBeTruthy();

    // Rate "Good" (3) -> advances to second entry (Tisch)
    await fireEvent.press(getByTestId('rating-btn-3'));

    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Tisch');
    });
  });

  it('uses quick-flip for English entries and reveals meaning and 4 FSRS ratings', async () => {
    const onFinish = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <ReviewScreen service={service} languageTrack="en" onFinish={onFinish} />
    );

    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('accomplish');
    });
    expect(queryByTestId('article-choice-row')).toBeNull();
    expect(getByTestId('reveal-answer-button')).toBeTruthy();

    await fireEvent.press(getByTestId('reveal-answer-button'));

    await waitFor(() => {
      expect(getByTestId('card-back')).toBeTruthy();
    });
    expect(getByTestId('card-meaning').props.children).toBe('完成；实现；达到');
    expect(getByTestId('rating-buttons-row')).toBeTruthy();
  });

  it('supports switching to spelling PracticeMode with German char bar and submitting FSRS rating', async () => {
    const onFinish = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <ReviewScreen service={service} languageTrack="de" onFinish={onFinish} />
    );

    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Apfel');
    });

    await fireEvent.press(getByTestId('practice-mode-toggle'));

    await waitFor(() => {
      expect(getByTestId('spelling-input')).toBeTruthy();
    });
    expect(getByTestId('german-char-bar')).toBeTruthy();
    expect(getByTestId('spelling-prompt-meaning').props.children).toBe('苹果');

    // Verify German special character bar inserts characters into spelling input
    await fireEvent.changeText(getByTestId('spelling-input'), 'Apf');
    await fireEvent.press(getByTestId('german-char-btn-ä'));
    expect(getByTestId('spelling-input').props.value).toBe('Apfä');

    // Type exact answer and submit
    await fireEvent.changeText(getByTestId('spelling-input'), 'Apfel');
    await fireEvent.press(getByTestId('submit-spelling-button'));

    await waitFor(() => {
      expect(getByTestId('spelling-feedback-banner')).toBeTruthy();
    });
    expect(getByTestId('rating-buttons-row')).toBeTruthy();

    await fireEvent.press(getByTestId('rating-btn-3'));
    await waitFor(() => {
      expect(queryByTestId('spelling-feedback-banner')).toBeNull();
    });
    expect(getByTestId('spelling-prompt-meaning').props.children).toBe('桌子');
  });

  it('speaks term via TTS and shows non-blocking warning when voice pack is missing', async () => {
    const speakMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, message: '未检测到德语语音包' });
    const tts: TtsPort = { speak: speakMock, stop: async () => {} };
    const ttsService = new EnlsService(db, systemClock, tts);

    const { getByTestId } = await render(
      <ReviewScreen service={ttsService} languageTrack="de" onFinish={jest.fn()} />
    );

    await waitFor(() => {
      expect(getByTestId('tts-speak-term-button')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('tts-speak-term-button'));
    expect(speakMock).toHaveBeenCalledWith('der Apfel', 'de', {
      voiceId: undefined,
      rate: 1,
    });

    await fireEvent.press(getByTestId('tts-speak-slow-button'));
    await waitFor(() => {
      expect(getByTestId('tts-warning-banner').props.children).toBe('未检测到德语语音包');
    });
    expect(speakMock).toHaveBeenLastCalledWith('der Apfel', 'de', {
      voiceId: undefined,
      rate: 0.75,
    });
  });

  it('supports consecutive multi-step Review Undo and in-review quick edit without losing queue', async () => {
    const { getByTestId } = await render(
      <ReviewScreen service={service} languageTrack="de" onFinish={jest.fn()} />
    );

    // Card 1: Apfel
    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Apfel');
    });
    await fireEvent.press(getByTestId('article-btn-der'));
    await fireEvent.press(getByTestId('rating-btn-3'));

    // Card 2: Tisch
    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Tisch');
    });
    await fireEvent.press(getByTestId('article-btn-der'));
    await fireEvent.press(getByTestId('rating-btn-4'));

    // Card 3: Stuhl
    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Stuhl');
    });

    // Undo once -> back to Tisch
    await fireEvent.press(getByTestId('review-undo-button'));
    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Tisch');
    });

    // Undo twice -> back to Apfel, and newRemainingToday restored to 20
    await fireEvent.press(getByTestId('review-undo-button'));
    await waitFor(() => {
      expect(getByTestId('card-front-term').props.children).toBe('Apfel');
    });
    expect((await service.getDashboardSummary('de')).newRemainingToday).toBe(20);

    // Reveal Apfel -> inline edit meaning -> save -> immediately updated in ReviewScreen
    await fireEvent.press(getByTestId('article-btn-der'));
    await fireEvent.press(getByTestId('review-edit-entry-button'));
    await waitFor(() => {
      expect(getByTestId('editor-meaning-input')).toBeTruthy();
    });
    await fireEvent.changeText(getByTestId('editor-meaning-input'), '红苹果');
    await fireEvent.press(getByTestId('editor-save-button'));

    await waitFor(() => {
      expect(getByTestId('card-meaning').props.children).toBe('红苹果');
    });
  });
});
