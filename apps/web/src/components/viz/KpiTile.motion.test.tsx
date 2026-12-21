// Its own file: motion reads prefers-reduced-motion once per module, so this
// must be the first render in the module to see motion allowed.
import { render, screen, waitFor } from "@testing-library/react";
import { setReducedMotion } from "@/test-setup";
import { KpiTile } from "./KpiTile";

test("counts up to the value when motion is allowed", async () => {
  setReducedMotion(false);
  const { container } = render(<KpiTile label="Orders" value={54_000} />);
  const visual = container.querySelector("[aria-hidden='true']")!;
  expect(visual.textContent).not.toBe("54,000");
  // Screen readers get the final value straight away.
  expect(screen.getByText("54,000", { selector: ".sr-only" })).toBeTruthy();
  await waitFor(() => expect(visual.textContent).toBe("54,000"), { timeout: 2000 });
});
