import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { EnlsService } from '../../domain/enlsService';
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
});
