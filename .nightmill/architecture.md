Propose what the ticket changes in the architecture, before anyone builds it.

The architecture is a LikeC4 model in `architecture/`, in C4 terms: systems and the people who use them, the containers a system consists of (applications, services, databases), and the components of a container. `architecture/spec.c4` defines these element kinds; keep it.

1. Read the story and the code, to see what the ticket touches.
2. If the model does not yet describe that part of the system as it is today, add it first, as the code shows it: do not guess.
3. Then change the model as the ticket needs: new or changed elements, relations with what they carry (such as "reads orders over HTTPS"), technologies. Remove what the ticket takes away. Keep the names of what stays, so that the change shows as a change.
4. Make sure views show what changed: a view of each affected system with `include *` is often enough.
5. If you decide something that someone could reasonably have decided otherwise, such as a new service rather than a module, or a database, write an architecture decision record in `docs/adr/<ticket>.md`: context, decision, the options you did not take and why, consequences. Otherwise write none.

Model only what matters to understand the system; no classes or functions. Write no code; the next stage does that, from your model.
