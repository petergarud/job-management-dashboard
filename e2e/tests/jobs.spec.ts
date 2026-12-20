import { expect, test } from "@playwright/test";

function uniqueName(prefix: string): string {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix} ${suffix}`;
}

test.describe("Job Management Dashboard E2E", () => {
  test("creates a job (PENDING), updates status, persists across reload, shows status history, and deletes", async ({
    page,
  }) => {
    const jobName = uniqueName("Fluid Dynamics Simulation");

    await page.goto("/");

    const nameInput = page.getByLabel("Job Name");
    const createButton = page.getByRole("button", { name: "Create Job" });

    await nameInput.fill(jobName);
    await createButton.click();

    await expect(nameInput).toHaveValue("");

    const jobRow = page.getByRole("listitem").filter({ hasText: jobName });
    await expect(jobRow).toBeVisible();
    await expect(jobRow.getByTestId("job-status-badge")).toHaveText("PENDING");

    const statusSelect = page.getByLabel(`Status for ${jobName}`);
    await statusSelect.selectOption("RUNNING");
    await expect(jobRow.getByTestId("job-status-badge")).toHaveText("RUNNING");

    await statusSelect.selectOption("COMPLETED");
    await expect(jobRow.getByTestId("job-status-badge")).toHaveText(
      "COMPLETED",
    );

    // Reload and verify persistence
    await page.reload();
    const reloadedRow = page.getByRole("listitem").filter({ hasText: jobName });
    await expect(reloadedRow).toBeVisible();
    await expect(reloadedRow.getByTestId("job-status-badge")).toHaveText(
      "COMPLETED",
    );

    // Open Job Status History View and verify all three appended entries (newest first)
    await page
      .getByRole("button", { name: `View history for ${jobName}` })
      .click();

    const historyDialog = page.getByRole("dialog", {
      name: `Status History: ${jobName}`,
    });
    await expect(historyDialog).toBeVisible();

    const historyItems = historyDialog
      .getByRole("list", { name: "Status history entries" })
      .getByRole("listitem");
    await expect(historyItems).toHaveCount(3);
    await expect(historyItems.nth(0)).toContainText("COMPLETED");
    await expect(historyItems.nth(1)).toContainText("RUNNING");
    await expect(historyItems.nth(2)).toContainText("PENDING");

    await historyDialog
      .getByRole("button", { name: "Close status history" })
      .click();
    await expect(historyDialog).toBeHidden();

    // Delete job and confirm removal persists across reload
    await page.getByRole("button", { name: `Delete ${jobName}` }).click();
    await expect(reloadedRow).toBeHidden();

    await page.reload();
    await expect(
      page.getByRole("listitem").filter({ hasText: jobName }),
    ).toHaveCount(0);
  });

  test("validates empty and whitespace-only job names client-side", async ({
    page,
  }) => {
    await page.goto("/");

    const nameInput = page.getByLabel("Job Name");
    const createButton = page.getByRole("button", { name: "Create Job" });

    await createButton.click();
    await expect(page.getByText("Job name is required.")).toBeVisible();

    await nameInput.fill("   ");
    await createButton.click();
    await expect(page.getByText("Job name is required.")).toBeVisible();
  });

  test("renders HTML/script payloads in job names as inert text", async ({
    page,
  }) => {
    const xssPayload = `<img src=x onerror="window.__xssTriggered=true"> ${Date.now()}`;

    await page.goto("/");

    await page.getByLabel("Job Name").fill(xssPayload);
    await page.getByRole("button", { name: "Create Job" }).click();

    const jobRow = page.getByRole("listitem").filter({ hasText: xssPayload });
    await expect(jobRow).toBeVisible();

    const triggered = await page.evaluate(
      () => (window as unknown as { __xssTriggered?: boolean }).__xssTriggered,
    );
    expect(triggered).toBeUndefined();

    await page.getByRole("button", { name: `Delete ${xssPayload}` }).click();
    await expect(jobRow).toBeHidden();
  });

  test("GET /api/jobs/paginated/ supports keyset pagination and rejects invalid params", async ({
    request,
  }) => {
    const createdIds: number[] = [];

    try {
      for (const label of ["PageTest-1", "PageTest-2", "PageTest-3"]) {
        const res = await request.post("/api/jobs/", {
          data: { name: uniqueName(label) },
        });
        expect(res.status()).toBe(201);
        const body = (await res.json()) as { id: number };
        createdIds.push(body.id);
      }

      const page1Res = await request.get("/api/jobs/paginated/?limit=2");
      expect(page1Res.status()).toBe(200);
      const page1 = (await page1Res.json()) as {
        results: Array<{ id: number; current_status: string }>;
        next_cursor: number | null;
      };
      expect(page1.results).toHaveLength(2);
      expect(page1.results[0].id).toBe(createdIds[2]);
      expect(page1.results[1].id).toBe(createdIds[1]);
      expect(page1.next_cursor).toBe(createdIds[1]);

      const page2Res = await request.get(
        `/api/jobs/paginated/?limit=2&cursor=${page1.next_cursor}`,
      );
      expect(page2Res.status()).toBe(200);
      const page2 = (await page2Res.json()) as {
        results: Array<{ id: number }>;
        next_cursor: number | null;
      };
      expect(page2.results.length).toBeGreaterThanOrEqual(1);
      expect(page2.results[0].id).toBe(createdIds[0]);

      const badLimit = await request.get("/api/jobs/paginated/?limit=101");
      expect(badLimit.status()).toBe(400);

      const badCursor = await request.get("/api/jobs/paginated/?cursor=abc");
      expect(badCursor.status()).toBe(400);
    } finally {
      for (const id of createdIds) {
        await request.delete(`/api/jobs/${id}/`);
      }
    }
  });
});
