# The API contract is the source of truth

Client and server must agree on every request and response. When each side defines its own copy of a payload type, they drift apart silently and the bug shows up at runtime.

## Find the contract first

Before changing anything that crosses the API boundary, find where the contract is defined: an OpenAPI file, or schemas it is generated from (Pydantic, TypeBox, Zod, protobuf or similar). Look for a generation script in the package manifest, `Makefile` or task runner. If you cannot find one, ask the user rather than inventing a new pattern.

## The rule

- **Change the schema first.** Any change to a request, response, error shape or status code starts in the contract's source schema.
- **Regenerate, don't hand-edit.** Run the project's generation commands to update the OpenAPI document and any generated client types. Never edit generated files by hand; your edits will be overwritten.
- **No mirrored types.** Do not write a type, interface or model that restates an API payload by hand. Import it from the contract or the generated types.
- **Update both sides in the same change.** A payload change that touches only the server or only the client is incomplete. Commit the schema, the generated output, the server and the client together.
- **Validate at the boundary.** The server validates every request body, query and path parameter against the schema and returns responses that match it. Document every status code the route can return, including errors.

## Breaking changes

Removing a field, renaming it, making an optional field required or changing its type is a breaking change. Point it out to the user before making it, and say which clients would break.

## Checklist before you finish

- [ ] Schema changed in its source location
- [ ] Generation commands run, generated files committed
- [ ] Server and client both updated
- [ ] Tests cover the new or changed fields, including invalid input
- [ ] No hand-written copies of payload types added
