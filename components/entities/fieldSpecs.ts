import type { SelectOption } from "@/components/common/NativeSelect";
import type { EntityFieldSpec } from "@/components/entities/EntityForm";
import {
  ACCOUNT_TYPE_LABELS,
  accountTypes,
  allCountries,
  allCurrencies,
  currencyName,
  PAYOR_CATEGORY_LABELS,
  payorCategories,
} from "@/lib/domain/entities";
import { CATEGORY_LABELS, providerCategories } from "@/lib/domain/providers";

// Built on the server and passed down, so the browser never renders a different Intl list.
export function currencyOptions(): SelectOption[] {
  return allCurrencies().map((code) => ({ value: code, label: `${code} — ${currencyName(code)}` }));
}

export function countryOptions(): SelectOption[] {
  return allCountries().map((country) => ({ value: country.code, label: country.name }));
}

function labelled<Key extends string>(keys: readonly Key[], labels: Record<Key, string>): SelectOption[] {
  return keys.map((key) => ({ value: key, label: labels[key] }));
}

export const accountTypeOptions = labelled(accountTypes, ACCOUNT_TYPE_LABELS);
export const payorCategoryOptions = labelled(payorCategories, PAYOR_CATEGORY_LABELS);
export const providerCategoryOptions = labelled(providerCategories, CATEGORY_LABELS);

const currencyField = (options: SelectOption[]): EntityFieldSpec => ({
  name: "currency",
  label: "Currency",
  kind: "select",
  required: true,
  options,
  placeholder: "Choose a currency",
});
const countryField = (options: SelectOption[]): EntityFieldSpec => ({
  name: "country",
  label: "Country",
  kind: "select",
  options,
  placeholder: "No country",
});
const websiteField = (hint: string): EntityFieldSpec => ({
  name: "domain",
  label: "Website",
  kind: "text",
  placeholder: "example.com",
  hint,
  autoComplete: "url",
});

// F-09
export function accountFields(): EntityFieldSpec[] {
  return [
    { name: "name", label: "Account name", kind: "text", required: true, placeholder: "Everyday checking" },
    {
      name: "institution",
      label: "Financial institution",
      kind: "text",
      required: true,
      placeholder: "Chase",
    },
    {
      name: "type",
      label: "Type",
      kind: "select",
      required: true,
      options: accountTypeOptions,
      placeholder: "Choose a type",
    },
    currencyField(currencyOptions()),
    { name: "balance", label: "Current balance", kind: "amount", required: true, placeholder: "0.00" },
    countryField(countryOptions()),
    { ...websiteField("Optional. The institution's website, for its logo."), wide: true },
  ];
}

// F-10
export function payorFields(): EntityFieldSpec[] {
  return [
    { name: "name", label: "Name", kind: "text", required: true, placeholder: "Acme Inc." },
    {
      name: "category",
      label: "Category",
      kind: "select",
      required: true,
      options: payorCategoryOptions,
      placeholder: "Choose a category",
    },
    currencyField(currencyOptions()),
    countryField(countryOptions()),
    { ...websiteField("Optional. Used to show the payor's logo."), wide: true },
  ];
}

// F-11
export function providerFields(): EntityFieldSpec[] {
  return [
    { name: "name", label: "Name", kind: "text", required: true, placeholder: "Verizon" },
    {
      name: "category",
      label: "Category",
      kind: "select",
      required: true,
      options: providerCategoryOptions,
      placeholder: "Choose a category",
    },
    currencyField(currencyOptions()),
    countryField(countryOptions()),
    {
      name: "address",
      label: "Address",
      kind: "text",
      placeholder: "Street, city",
      wide: true,
      autoComplete: "off",
    },
    { ...websiteField("Optional. Used to show the provider's logo."), wide: true },
  ];
}
