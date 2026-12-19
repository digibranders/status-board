# Progress Log

- Task 1 | 69fb5ca | `cd agent && go test ./internal/wire -count=1 && go vet ./internal/wire` passed
- Task 2 | 597057f | `cd agent && go test ./internal/hostmetrics -count=1 && go vet ./internal/hostmetrics` passed
- Task 3 | b55beb4 | `cd agent && go test ./internal/cgroups -count=1 && go vet ./internal/cgroups` passed
- Task 4 | ecf963c | `cd agent && go test ./internal/systemdstate -count=1 && go vet ./internal/systemdstate` passed
- Task 5 | 08d01bb | `cd agent && go test ./internal/docker -count=1 && go vet ./internal/docker` passed
- Task 6 | 440c963 | `cd agent && go test ./internal/software -count=1 && go vet ./internal/software` passed
- Task 7 | ae1fd94 | `cd agent && go test ./internal/spool ./internal/push -count=1 && go vet ./internal/spool ./internal/push` passed
- Task 8 | 4a6ab73 | `cd agent && go test . -count=1 && go vet ./...` and linux amd64/arm64 cross-builds passed
- Task 9 | da7f22d | `test/backend-test/test-servers-migration.js` and eslint passed
- Task 10 | 88d603f | `test/backend-test/test-servers-crud.js` and eslint passed
- Task 11 | b52a455 | `test/backend-test/test-servers-payload.js` and eslint passed
- Task 12 | 6a0ce37 | `test/backend-test/test-servers-matching.js` and eslint passed
- Task 13 | f6b3d7f | `test/backend-test/test-servers-status.js` and eslint passed
- Task 14 | 89da0cb | `test/backend-test/test-servers-ingest.js` and eslint passed
- Task 15 | eb57267 | `test/backend-test/test-servers-monitors.js`, `test-servers-crud.js` and eslint passed
- Task 16 | a988f9f | `test/backend-test/test-servers-rollup.js` and eslint passed
- Task 17 | 167e88f | `test/backend-test/test-servers-metrics.js` and eslint passed
- Task 18 | c7ee4aa | `test/backend-test/test-servers-install.js` and eslint passed
