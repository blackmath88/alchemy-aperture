# Official ASCOM Alpaca SDK fixture

Use Node 25.8.2 and a local Distilled checkout at fc948a0d9cc4912e8b029ced81f0531e545dbccc. From this directory, with the three locked packages installed locally, run:

```sh
npm test -- /path/to/distilled
```

An offline npm cache containing the locked tarballs also supports `npm ci --offline --ignore-scripts` here. The probe has its own dependency tree. The generator uses the full supplied ASCOM Alpaca Device API v1 YAML, which carries its MIT notice. Distilled's license accompanies the experiment.

The test converts and generates twice with untagged unions and compares both outputs with the checked-in module and expected SHA-256. It invokes the generated putCameraDeviceNumberStartexposure export using Distilled core rc.20 and Effect 4.1.4. The handwritten protocol reads the generated HTTP method and route annotation, adds the API prefix, encodes form fields and maps a nonzero ErrorNumber into a failed Effect. The injected transport consumes a Web Request in memory and returns a Web Response. Only StartExposure is exercised. The receipt records the two observed requests and their HTTP-200 fixture outcomes.
