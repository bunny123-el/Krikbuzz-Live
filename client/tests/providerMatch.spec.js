import { test, expect } from '@playwright/test';

function fulfillJson(route, body) {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });
}

test('completed provider matches show the final result and skip ball-by-ball requests', async ({ page }) => {
  let ballRequests = 0;
  await page.route('**/api/cricket/matches/final-match**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/scorecard')) {
      return fulfillJson(route, {
        scorecard: [{
          inning: 'Home Inning 1',
          batting: [{ name: 'Opener', r: 42, b: 30, fours: 5, sixes: 1 }],
          bowling: [{ name: 'Fast Bowler', o: 4, r: 25, w: 2, eco: 6.25 }]
        }]
      });
    }
    if (path.endsWith('/balls')) {
      ballRequests += 1;
      return fulfillJson(route, { balls: [], available: false });
    }
    return fulfillJson(route, {
      match: {
        id: 'final-match',
        name: 'Home vs Away Final',
        status: 'Home won by 5 wickets',
        matchEnded: true,
        bbbEnabled: true,
        teams: ['Home', 'Away'],
        highlights: ['Home chased the target.']
      }
    });
  });

  await page.goto('/match/live/final-match');

  await expect(page.getByText('Final result')).toBeVisible();
  await expect(page.locator('.provider-result-card').getByText('Home won by 5 wickets')).toBeVisible();
  await expect(page.getByText('Fast Bowler')).toBeVisible();
  await expect(page.getByText('Home chased the target.')).toBeVisible();
  await expect(page.getByText('Ball-by-ball commentary is unavailable for this match.')).toBeVisible();
  expect(ballRequests).toBe(0);
});

test('provider ball-by-ball unavailability is informational, not a red error', async ({ page }) => {
  let ballRequests = 0;
  await page.route('**/api/cricket/matches/live-match**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/scorecard')) return fulfillJson(route, { scorecard: [] });
    if (path.endsWith('/balls')) {
      ballRequests += 1;
      return fulfillJson(route, { balls: [], available: false });
    }
    return fulfillJson(route, {
      match: {
        id: 'live-match',
        name: 'Home vs Away',
        status: 'Live',
        matchEnded: false,
        bbbEnabled: true,
        teams: ['Home', 'Away']
      }
    });
  });

  await page.goto('/match/live/live-match');

  await expect(page.getByText('Ball-by-ball commentary is unavailable for this match.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(ballRequests).toBe(1);
});
