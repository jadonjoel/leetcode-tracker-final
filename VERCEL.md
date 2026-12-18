# Deploy Loop to Vercel

1. Push this project to a Git provider connected to Vercel.
2. In Vercel, import the repository and set **Root Directory** to `LeetcodeTracker` (the project is inside the repository's top-level `VS code` directory).
3. Leave the Framework Preset as **Other**. No build command or output directory is required; Vercel serves `public/` and runs the API function in `api/`.
4. Deploy. The app's public profile, problem catalog, and spreadsheet lookup APIs run through the Vercel function.

Dashboard data remains in the browser, as it does locally. The private LeetCode session is held in server memory by the current app, which Vercel does not guarantee across separate function requests. Private submission sync and account imports may therefore disconnect or fail on Vercel. Use the local app for reliable private-session sync until session storage is adapted for a serverless deployment.

To run locally, continue using `npm start` from this directory.
