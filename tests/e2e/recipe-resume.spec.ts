import { test, expect, Page } from '@playwright/test';

const username = "changeme@example.com"
const password = "MyPassword"

// mobile browsers unload background tabs and load them again when the user comes back,
// so the cook progress and the scroll position must survive a reload of the page
async function createLongRecipe(page: Page, name: string) {
    const created = await page.request.post('/api/recipes', { data: { name } });
    expect(created.ok()).toBeTruthy();
    const slug: string = await created.json();

    const longText = Array.from({ length: 12 }, (_, i) => `Sentence ${i + 1} of the step text.`).join(' ');
    const patched = await page.request.patch(`/api/recipes/${slug}`, {
        data: {
            // the recipe editor always sends a reference id, and the ingredient checkboxes depend on it
            recipeIngredient: Array.from({ length: 8 }, (_, i) => ({ referenceId: crypto.randomUUID(), quantity: 1, note: `ingredient ${i + 1}` })),
            recipeInstructions: Array.from({ length: 15 }, (_, i) => ({ summary: `Step summary ${i + 1}`, text: longText })),
        },
    });
    expect(patched.ok()).toBeTruthy();
    return { slug, id: (await patched.json()).id as string };
}

function stepCard(page: Page, summary: string) {
    // the page also renders the steps for print and for both cook mode layouts, which are hidden
    return page.locator('.v-card', { visible: true }).filter({ has: page.getByText(summary, { exact: true }) }).last();
}

test.describe('recipe page state after the page loads again', () => {
    test.use({ viewport: { width: 400, height: 800 } });

    test('keeps completed steps, checked ingredients, scale and scroll position', async ({ page }) => {
        const login = await page.request.post('/api/auth/token', { form: { username, password } });
        expect(login.ok()).toBeTruthy();

        const { slug } = await createLongRecipe(page, `Resume Recipe ${Date.now()}`);

        try {
            // the meal plan link sets the scale through the query
            await page.goto(`/g/home/r/${slug}?scale=2`);
            await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();

            await page.locator('.ingredient-list-item', { visible: true }).first().click();
            await expect(page.locator('.ingredient-list-item', { visible: true }).first().locator('input[type=checkbox]')).toBeChecked();

            const firstStep = stepCard(page, 'Step summary 1');
            await firstStep.click();
            await expect(firstStep).toHaveClass(/disabled-card/);

            await page.evaluate(() => window.scrollTo({ top: 2500, behavior: 'instant' }));
            await page.waitForTimeout(400);
            const scrollBefore = await page.evaluate(() => window.scrollY);
            expect(scrollBefore).toBeGreaterThan(2000);

            // the same as the browser bringing back a tab that it unloaded
            await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
            await page.reload();

            await expect(stepCard(page, 'Step summary 1')).toHaveClass(/disabled-card/);
            await expect(stepCard(page, 'Step summary 2')).not.toHaveClass(/disabled-card/);
            await expect(page.locator('.ingredient-list-item', { visible: true }).first().locator('input[type=checkbox]')).toBeChecked();
            expect(new URL(page.url()).searchParams.get('scale')).toBe('2');
            await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore - 50);
        }
        finally {
            await page.request.delete(`/api/recipes/${slug}`);
        }
    });

    test('does not change the scroll position after navigation inside the app', async ({ page }) => {
        const login = await page.request.post('/api/auth/token', { form: { username, password } });
        expect(login.ok()).toBeTruthy();

        const { slug } = await createLongRecipe(page, `Resume Nav Recipe ${Date.now()}`);

        try {
            await page.goto(`/g/home/r/${slug}`);
            await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();
            await page.evaluate(() => window.scrollTo({ top: 2500, behavior: 'instant' }));
            await page.waitForTimeout(400);

            await page.goto('/g/home');
            await page.locator(`a[href$="/r/${slug}"]`).first().click();
            await expect(page).toHaveURL(new RegExp(`/r/${slug}$`));
            await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();

            expect(await page.evaluate(() => window.scrollY)).toBeLessThan(100);
        }
        finally {
            await page.request.delete(`/api/recipes/${slug}`);
        }
    });
});

test.describe('recipe page state after the back button', () => {
    test.use({ viewport: { width: 400, height: 800 } });

    for (const { name, leave } of [
        { name: 'a page inside the app', leave: async (page: Page) => page.locator('a[href="/g/home"]', { visible: true }).first().click() },
        { name: 'another site', leave: async (page: Page) => page.goto('about:blank') },
    ]) {
        test(`keeps completed steps and scroll position after a visit to ${name}`, async ({ page }) => {
            const login = await page.request.post('/api/auth/token', { form: { username, password } });
            expect(login.ok()).toBeTruthy();

            const { slug } = await createLongRecipe(page, `Resume Back Recipe ${Date.now()}`);

            try {
                await page.goto('/g/home');
                await page.locator(`a[href$="/r/${slug}"]`).first().click();
                await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();

                await stepCard(page, 'Step summary 2').click();
                await page.evaluate(() => window.scrollTo({ top: 2500, behavior: 'instant' }));
                await page.waitForTimeout(400);
                const scrollBefore = await page.evaluate(() => window.scrollY);

                await leave(page);
                await page.waitForTimeout(400);
                await page.goBack();

                await expect(stepCard(page, 'Step summary 2')).toHaveClass(/disabled-card/);
                await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore - 50);
            }
            finally {
                await page.request.delete(`/api/recipes/${slug}`);
            }
        });
    }
});

test.describe('cook mode columns after the page loads again', () => {
    test.use({ viewport: { width: 1400, height: 800 } });

    test('keeps the scroll position of the instructions column', async ({ page }) => {
        const login = await page.request.post('/api/auth/token', { form: { username, password } });
        expect(login.ok()).toBeTruthy();

        const { slug } = await createLongRecipe(page, `Resume Cook Recipe ${Date.now()}`);

        try {
            await page.goto(`/g/home/r/${slug}?cook=true`);
            const instructionsColumn = page.locator('.v-col.overflow-y-auto', { visible: true }).nth(1);
            await expect(instructionsColumn).toBeVisible();

            await instructionsColumn.evaluate(el => el.scrollTo({ top: 1500, behavior: 'instant' }));
            await page.waitForTimeout(400);
            const scrollBefore = await instructionsColumn.evaluate(el => el.scrollTop);
            expect(scrollBefore).toBeGreaterThan(1000);

            await page.goto(`/g/home/r/${slug}?cook=true`);

            await expect.poll(() => instructionsColumn.evaluate(el => el.scrollTop)).toBeGreaterThan(scrollBefore - 50);
        }
        finally {
            await page.request.delete(`/api/recipes/${slug}`);
        }
    });
});

test.describe('scale in the URL, back and forward, and clear progress', () => {
    test.use({ viewport: { width: 400, height: 800 } });

    test.beforeEach(async ({ page }) => {
        const login = await page.request.post('/api/auth/token', { form: { username, password } });
        expect(login.ok()).toBeTruthy();
    });

    test('restores the scroll position after back and then forward', async ({ page }) => {
        const { slug } = await createLongRecipe(page, `Resume Forward Recipe ${Date.now()}`);

        try {
            await page.goto('/g/home');
            await page.locator(`a[href$="/r/${slug}"]`).first().click();
            await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();
            await page.evaluate(() => window.scrollTo({ top: 2500, behavior: 'instant' }));
            await page.waitForTimeout(400);
            const scrollBefore = await page.evaluate(() => window.scrollY);

            await page.goBack();
            await page.waitForURL(/\/g\/home$/);
            await page.goForward();

            await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();
            await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore - 50);
        }
        finally {
            await page.request.delete(`/api/recipes/${slug}`);
        }
    });

    test('keeps the scale and cook mode in the URL together', async ({ page }) => {
        const { slug } = await createLongRecipe(page, `Resume Scale Recipe ${Date.now()}`);

        try {
            await page.goto(`/g/home/r/${slug}?scale=2`);
            await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();

            await page.getByRole('button', { name: 'Cook Mode' }).filter({ visible: true }).first().click();
            await expect.poll(() => new URL(page.url()).searchParams.get('cook')).toBe('true');
            expect(new URL(page.url()).searchParams.get('scale')).toBe('2');

            await page.reload();
            await expect.poll(() => new URL(page.url()).searchParams.get('scale')).toBe('2');
            expect(new URL(page.url()).searchParams.get('cook')).toBe('true');
        }
        finally {
            await page.request.delete(`/api/recipes/${slug}`);
        }
    });

    test('clear progress clears the checks but not the scale, and undo puts them back', async ({ page }) => {
        const { slug } = await createLongRecipe(page, `Resume Clear Progress Recipe ${Date.now()}`);

        try {
            // a scale from a meal plan link is not progress
            await page.goto(`/g/home/r/${slug}?scale=2`);
            await expect(page.getByText('Step summary 1', { exact: true }).filter({ visible: true })).toBeVisible();
            const clearProgress = page.getByRole('button', { name: 'Clear Progress' }).filter({ visible: true });
            await expect(clearProgress).toHaveCount(0);

            await stepCard(page, 'Step summary 1').click();
            await page.locator('.ingredient-list-item', { visible: true }).first().click();
            await expect(clearProgress).toHaveCount(1);

            await clearProgress.click();
            await expect(stepCard(page, 'Step summary 1')).not.toHaveClass(/disabled-card/);
            await expect(page.locator('.ingredient-list-item', { visible: true }).first().locator('input[type=checkbox]')).not.toBeChecked();
            expect(new URL(page.url()).searchParams.get('scale')).toBe('2');
            await expect(clearProgress).toHaveCount(0);

            await page.getByRole('button', { name: 'Undo' }).click();
            await expect(stepCard(page, 'Step summary 1')).toHaveClass(/disabled-card/);
            await expect(page.locator('.ingredient-list-item', { visible: true }).first().locator('input[type=checkbox]')).toBeChecked();
        }
        finally {
            await page.request.delete(`/api/recipes/${slug}`);
        }
    });
});
