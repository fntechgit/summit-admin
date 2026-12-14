/**
 * @jest-environment jsdom
 */
import React from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import SponsorSettingsForm from "..";

jest.mock(
  "openstack-uicore-foundation/lib/components/mui/formik-inputs/datepicker",
  () => () => null
);

const submitWith = async (sponsorSupportEmail) => {
  const onSubmit = jest.fn();
  render(
    <SponsorSettingsForm
      settings={{ sponsor_support_email: sponsorSupportEmail }}
      summitTZ="UTC"
      onSubmit={onSubmit}
    />
  );

  await act(async () => {
    await userEvent.click(screen.getByRole("button", { name: "general.save" }));
  });

  return onSubmit;
};

describe("SponsorSettingsForm sponsor support email", () => {
  it.each([
    "name@company",
    "a..b@fntech.com",
    ".a@fntech.com",
    "a@fntech.c",
    "not-an-email"
  ])("does not submit %s, which the API rejects", async (email) => {
    const onSubmit = await submitWith(email);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("validation.email")).toBeInTheDocument();
  });

  it.each(["", "  help@fntech.com  ", "first.last+tag@sub.fntech.co"])(
    "submits %j",
    async (email) => {
      const onSubmit = await submitWith(email);

      expect(onSubmit).toHaveBeenCalledTimes(1);
    }
  );
});
