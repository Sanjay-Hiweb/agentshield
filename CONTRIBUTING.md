# Contributing

Use Node.js 22 or later. Run `npm test` from the checkout. No install is required.
Keep the scanner offline and dependency-free. Never execute scanned commands.
Use synthetic secrets, reserved .invalid domains and inert fixtures only.

For a detection change, add a positive case and a benign near miss to
`test/agent.test.js`. Include the expected rule, point impact and a concrete fix.
Run both examples and update the README if results change. Check that JSON,
terminal and HTML output contain no matched source snippets. Describe the
threat and any false positives in your pull request. Avoid posting sensitive
reports in public issues.
