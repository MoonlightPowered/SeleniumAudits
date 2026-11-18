
# Introduction to Selenium for agents

This is the workspace to audit the Selenium Project. \
Selenium is primarily a PaperMC/Paper fork on the latest version of Minecraft that
ports the server-side combat mechanics from 1.8, taking PandaSpigot 1.8 as a reference.

Selenium is designed specifically to target server-side features, which means we won't attempt
to imitate client-side mechanics on the server via protocol hacks or workarounds.

## Goal

When running Selenium, a player connecting through ViaRewind using a 1.8 client should be unable
to tell the difference from a real PandaSpigot 1.8 server in terms of combat.

This means features such as world generation, which doesn't directly influence combat, are not
required to be ported.

## Companions

Given Selenium, the main project, is forbidden to re-create client-side mechanics, it
has a couple of companion projects that take on this responsibility:

1. SeleniumClient: A Fabric client-side mod that, analogous to Selenium, ports the client-side
changes that make 1.8 combat possible in modern clients.

2. SeleniumExtras: A Paper plugin that tries to imitate client-side mechanics server-side, which
are forbidden in Selenium. Its primary use case is for non-highly-competitive servers that cannot
guarantee their players to have the SeleniumClient installed, to still have access to certain 
1.8 client-side mechanics.

## Workflow

When auditing selenium, first create a new iteration folder under the name format "<4-digit-counter>.<name-of-the-audit>",
then make an audit plan, and save it inside.

Your audit plan has to include:
1. What is going to be audited
2. What resources will you be comparing
3. What tests will be performed
4. What is the criteria for passing
5. What steps will be followed to perform the audit

Then start working. For multi-area audits, write one report for each area inside a "reports" subdirectory
in your iteration folder. Temporary patches always have to be feature patches and have to be saved in a "patches"
subdirectory at the end of the run. Logs with debug information used during the audit have to be saved in
a "logs" subdirectory at the end of the run as well.

Once the audit is done write a full report, which should contain the following:
1. A summary of what was evaluated
2. A summary of the findings
3. A list of proposed fixes and recommendations

If your proposed fixes are patches, store them in a "fixes" subdirectory, use feature patches and make clear
distinction between Minecraft, Paper or other upstream sources.

For multi-session audits conducted over multiple days, save all the context needed to continue the audit in a
Markdown file called "HANDOFF_NOTES.md" in the main directory of this project. \
This file has to contain the state of the audit, what have you learned from the project and references, and
what other useful information the next agent can make use to complete the audit. \
This file can be overridden with new information should the audit take more than two sessions. \
Once an audit is concluded, you can prompt the user to remove the handoff notes.

## Considerations

The file ACCEPTED_PARITY_ISSUES.md contains a list of parity issues that were noticed during audits but have been
deemed as acceptable. None of these should be taken into consideration during an audit unless explicitly stated.

Logs are free to have any size while conducting the audit, however, before commiting logs, trim all that are too big
to not be heavier than 5MB.

