# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/meviusorg5799/iban-validator-20261217/rank.svg)](https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/meviusorg5799/iban-validator-20261217/reward.svg)](https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

An entry for the [make.fun](https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
bounty **Fastest Bulk IBAN Checksum Validator in Node**: validate about a
hundred thousand candidate IBANs per run (ISO 13616 mod-97), least CPU time
wins.

`main.ts` (Node 22, standard library only) reads the one file in `/input`
(`<id>.in`) and writes one answer per input line to `/output/<id>.out`:
`<CC> VALID`, `<CC> INVALID`, or `XX INVALID` when the line has fewer than
two leading ASCII letters after spaces are stripped and the line is
upper-cased. A line is valid when it is 15–34 characters, matches
`^[A-Z]{2}\d{2}[A-Z0-9]+$`, and the first four characters moved to the end
(with letters replaced by 10–35) give a number congruent to 1 mod 97.

## How it is fast

- **One packed byte table.** Each input byte maps to a single integer:
  `(multiplier << 6) | value` for alphanumeric bytes (multiplier 10 for a
  digit, 100 for a letter), and a negative class for space, LF, and
  everything else. No regex, no BigInt, no per-line strings.
- **Head-deferred mod-97.** The rearranged number is body followed by the
  first four characters; the head always expands to exactly 6 digits, so
  the total is `body * 10^6 + head` and `10^6 mod 97 = 27`. Only the body
  is accumulated during the scan; the head is folded in once per line.
- **Triple-chunk accumulation.** Body characters are consumed three at a
  time; the accumulator starts each triple below 97, so three steps stay
  in exact int32 range and one `% 97` per triple keeps it small.
  Benchmarking showed this beats reducing at every character and beats
  deferring the reduction until the accumulator is a large double.
- **Native skip for hopeless lines.** A bad character, an over-long body,
  or an impossible head abandons the line immediately; the remainder is
  skipped with `Buffer.indexOf` (a native memchr) instead of being walked.
- **Byte-direct output.** Answers are written as bytes into a preallocated
  buffer, grown only if an input of mostly empty lines needs it.

## Local check

```sh
node main.ts <input.in> <output.out>
```

With no arguments it uses `/input` and `/output` as the grader does.

## License

MIT — see [LICENSE](LICENSE).
